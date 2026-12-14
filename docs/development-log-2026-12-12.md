# Maelstrom VTT development log

Read the [project brief](project-brief.md) for the product goal, the reasoning behind these changes, the remaining work and how to verify it.

December 12–13, 2026 · Windows desktop and web project · 1.3.8 source (`b1e9480e`)

## Windows launch checks

**December 12 follow-up.** Claude independently tested both launch paths on the development PC and reported the results to the project owner. The source build on F: launched with Electron 45.2.1, stayed open and loaded the map page. The installed MVTT 1.3.8 in `C:\Program Files\Maelstrom VTT` also launched and stayed open. Claude reported no sandbox or access errors, no `--no-sandbox` switch on either run and the application's normal `sandbox: true` setting.

The earlier directory access error occurred in the restricted Codex command runner. The source also started outside that runner without changing the F: folder permissions. This points to an environment-specific failure. The exact interaction between the two sandboxes remains unconfirmed. Treat the runner limitation separately from MVTT release defects. No Electron version, application sandbox setting or Windows permission was changed to resolve it.

These checks establish startup on this PC. The earlier 88-check suite and the 200-visit measurements below still describe the versions and settings originally tested. Track broader testing on 45.2.1, clean installation, upgrades and rollback under release verification. See [startup and resource loading](#startup-and-resource-loading) for the follow-up.

## Startup and resource loading

**Priority 2, December 12.** The launcher used to import the whole desktop through the map and window components. The GM and player now start with the launcher, shared rules and session controls. Choosing My Campaigns or focusing the join form starts loading the tabletop. Play, Join and agent hosting all wait for the code before starting a host or claiming a seat. A failed download leaves the form ready to resubmit. The map view comes with the tabletop so the first shared scene does not need another request for that view.

The eleven registered character wizards, map editor, combat tracker, party sheet, starships, sound, assets and stage controls load when opened. A closed window keeps its downloaded code available for next time. Campaign data and visual settings are unchanged. A comparison of the built stylesheets found the same rules in the same order and identical font definitions. Loading the styles in the wrong order had changed the position of the raised-hand badge in development.

| JavaScript requested | Before | After |
|---|---:|---:|
| Login, decoded bytes | 2,732,480 | 768,342 |
| Login, compressed bytes | 836,749 | 250,624 |
| Launcher and basic tabletop together, decoded bytes | 2,732,480 | 2,138,632 |
| Launcher and basic tabletop together, transferred script bodies | 836,749 | 661,961 |

The last two rows count the launcher, tabletop and shared manual dice module. They exclude independently loaded 3D dice, effect and thumbnail scripts, artwork, styles and fonts. The login screen transfers 70% less JavaScript. Opening the basic tabletop still transfers about 21% less across those scripts. Vite continues to warn about large chunks. The warning threshold is unchanged.

### Measured startup times

Each number is a median in milliseconds over seven fresh process and profile visits per build and condition. The [28 individual runs](startup-2026-12-12.csv) include both sides. The network limit applied to the Chrome player only, with 15 ms of simulated latency. The GM used the same computer throughout. Operating system file caches were left alone.

| Milestone or interval | Loopback before | Loopback after | 10 Mbps before | 10 Mbps after |
|---|---:|---:|---:|---:|
| Process launch to My Campaigns | 942 | 824 | 891 | 857 |
| Host command to GM sidebar | 347 | 367 | 341 | 371 |
| Player navigation to login form | 295 | 375 | 945 | 422 |
| Join click to player sidebar | 1,025 | 988 | 1,280 | 1,124 |
| Player navigation to sidebar | 1,352 | 1,411 | 2,260 | 1,572 |
| Open map to GM image | 688 | 695 | 703 | 682 |
| Open map to player image | 1,017 | 1,011 | 1,043 | 1,025 |
| Player navigation to first map | 2,374 | 2,387 | 3,287 | 2,639 |
| First GM editor open | 37 | 42 | 37 | 42 |
| First player settings open | 49 | 49 | 49 | 49 |
| First GM character selection | 49 | 44 | 53 | 51 |
| First GM Ironsworn wizard | 46 | 46 | 48 | 44 |

The navigation totals include rapid automated form entry, button animation, connecting and, for the last milestone, opening and sharing the image. Each interval has its own median. The map check waits for the visible tiles to decode and gives the page time to paint. The generated image compresses easily. Large campaign archives and detailed multi-layer scenes may behave differently.

**What changed for players.** At 10 Mbps the form appeared 523 ms sooner, the sidebar 688 ms sooner and the map 648 ms sooner. The gain came primarily before the map request. On loopback, opening the link immediately after hosting gave a slower median login (+80 ms) and almost the same time to map (+13 ms). In a separate control without concurrent host startup, the same web server code served both builds to fresh contexts in one Chrome process. Across 12 pairs with alternating order, navigation to a painted login form fell from 143 to 91 ms. The control isolates the browser path. It does not establish the cause of the concurrent-run difference.

**First-use costs.** Hosting by agent took 20–30 ms longer. The GM editor added 5 ms. In the final visit of each group the first GM combat, party, sound, assets and stage windows took 20–33 ms each. Starships opened immediately after hosting took 840 and 989 ms. With 2.5 seconds for startup to settle, three fresh Traveller visits took 50, 53 and 49 ms to open it. A diagnostic profile during startup attributed about 511 ms of one long task to the first WebGL context for 3D dice. Verify that observation on the release desktop before changing dice behavior.

All 11 wizard modules loaded and exposed their expected components. A separate UI pass opened the ten referenced by built-in game manifests. Empty-book prompts were expected where the fixture had no matching game content. The Pathfinder component was checked at module level only. The suite separately exercised character creation in C&C, page navigation in 5E and AD&D 2E, and a pack-defined wizard.

### How to repeat the comparison

The source checkpoint is `33bfd7fa`. The earlier benchmark is `e97298ac`, with the same application as rollback branch `mvtt-before-startup-1cfc222a`. For the baseline, the Vite build reproduced the original `index-ObRgPk9w.js` and `index-Hl-yJOKT.css`. Both timed builds used the same frame-based readiness checks. The first exploratory timings used longer automation polling intervals and are excluded.

Run from the project root in a fresh PowerShell session. The checks use disposable campaigns, a generated 2,304 × 2,048 map, a loopback host and a fresh Chrome player. The default command runs one visit. For repeated comparisons, run each network setting separately and keep other desktop tests idle.

```powershell
npm.cmd run build
$env:MVTT_STARTUP_RUNS = '7'
$env:MVTT_STARTUP_MBIT = '0'
npm.cmd run check:startup
$env:MVTT_STARTUP_MBIT = '10'
npm.cmd run check:startup
```

The project suite passed **89 of 89** checks, including the new startup test, with software rendering. It exercised a blocked tabletop download with no seat connection, resubmission, a failed combat tracker download, reopening that window on the same socket, and a saved sign-in after reload. The benchmark checks the first map on both sides, the editor, player settings, character selection, an Ironsworn wizard and each deferred window, including starships in a separate Traveller campaign.

The timing runs used accelerated compositing. The suite and timings used the existing isolated Electron 40.10.2 test runtime with sandboxing disabled only for those test processes. MVTT's pinned runtime, application sandbox and Windows permissions were unchanged. Release verification on normally sandboxed Electron 45.2.1 belongs to Priority 6. Physical laptop testing and the three-hour session were not run.

## Component ownership and dependencies

**Priority 3, December 12.** The old check reported 29 missing directories. Tracing the code found 28 IDs used by built-in campaigns and one reserved ID. The seat's Cards setting works independently of `abilityCards`. Ironsworn and Starforged use `assetsCards`. No feature was activated or renamed.

The [feature index](feature-owners.md) gives a source file and named export for every ID. The check compares the registry, type union, resolved campaign variants and index. An export confirms where to start reading. The [damage scale checks](#ruleset-independence-and-damage-scales) test behavior separately.

### What moved

The table counts source lines through the last nonblank line. The review used 900 lines to locate large renderer files. It adds no file size rule to the build.

| File | Before | After | Responsibility moved |
|---|---:|---:|---|
| `src/dice/models.ts` | 1,698 | 578 | Geometry, colliders, emblems, inclusions and surface painting |
| `src/party/PartySheet.tsx` | 1,202 | 852 | Party data types, formation, watch order, stash and party marker |
| `src/core/parts/Parts.tsx` | 1,194 | 188 | Individual sheet controls and shared inventory drag identifiers |
| `src/dice/gilded.ts` | 1,190 | 445 | Canvas textures and their cache |
| `src/App.tsx` | 1,058 | 850 | Imported scene preparation, targeting indexes and dice preferences |
| `src/setup/SetupScreen.tsx` | 1,023 | 866 | Recent games, invite copying and launcher help |
| `src/characters/Wizard35.tsx` | 1,011 | 882 | Instructions, choice lists and reading cards |
| `src/ui/Windows.tsx` | 1,004 | 799 | Remembered positions, sizing and screen bounds |
| `src/ui/Desktop.tsx` | 927 | 717 | Sidebar entries and window commands |
| `src/session/useSession.ts` | 914 | 826 | Host and join actions with the launcher's shared input types |
| `src/table/combatVfxShaders.ts` | 913 | 597 | Sprite textures and ribbon geometry |
| `src/characters/WizardAstra.tsx` | 910 | 640 | Career state and rolls across terms and build modes |
| `src/combat/CombatTracker.tsx` | 906 | 222 | Entry rendering, numeric edits and confirmation controls |

The largest renderer file is now `WizardPfrpg.tsx` at 898 lines. Some host modules remain larger. The table server went from 4,881 to 4,703 lines and map state from 3,220 to 3,134. Audio has a per-table controller. Map restoration reuses the live validators. Keep seat checks beside message handling and keep visibility, mutation and undo coordinated. The [module guide](desktop-modules.md) explains these boundaries. The refactor changes no save format or game rule.

### Verification

- `npm run check:project -- --desktop` passed 91 of 91 checks on the rebuilt source. The suite now includes host sound and saved audio tests. GUI coverage includes returning from the stash to the party marker and taking an Astra career through training, a switch to Quick Build and back, survival, mustering out and outfitting.
- `npm run coverage` passed for 12 manifests, 15 campaign rulesets and 82 components. The cycle check expanded from 148 selected modules to all 382 renderer TypeScript modules. It follows static value imports and re-exports, including inside lazy screens. Temporary negative tests rejected six invalid owner or type cases, a cycle, an eager desktop import and a drag helper importing the slot bar.
- Additional GM and browser walkthroughs passed for party formation and watches, quick slots and pop-outs, reconnects and session controls, the C&C sidebar and B1 story navigation, Basic Fantasy sheets and the eleven-page 3.5E wizard through combat. The Basic Fantasy run covered 14 checks and 29 controls. Dice remained visible at each screen edge and after resizing. All nine combat previews produced nontransparent canvas pixels without reported shader errors in an isolated map. This checks rendering, without establishing pixel-for-pixel visual parity.
- Standalone walkthroughs now use the shared background-window test arguments. Some needed to wait for the test agent file, target a nested record title or select the existing gender dropdown. The quick-slot test compares every module ID with the host shelf, which held six books on this run. The 3.5E test selects the named longsword row and allows six animated rolls to finish. These adjustments are confined to the tests.
- The final browser smoke run transferred 250,694 compressed script bytes at login, 70 more than Priority 2's measured build. Deferred loading and recovery passed. The bundler still warns about large chunks. No new performance benchmark or physical laptop result is claimed.

**Test environment.** Desktop automation used disposable profiles, Electron 40.10.2, software rendering and a sandbox override scoped to those test processes. Production remains on Electron 45.2.1 with its normal sandbox. Windows permissions were unchanged. Installer, upgrade and release-runtime checks remain under Priority 6.

**Rollback.** The local branch `mvtt-before-organization-db5d91e1` preserves the pre-change source. The code and checks are in `ce14040d`.

## Ruleset independence and damage scales

**Priority 4, December 12.** The initial pack could describe the attack and the defender but had no formula that could read the rolled amount and convert it for that defender. A 3-ring hit applied 3 dot wounds instead of 30. The GM, browser player and reopened campaign all repeated the same value. The [written expectations and first mismatch](damage-scales.md) were saved in `30dde17d` before the engine changed. The rollback branch `mvtt-before-scales-b39bd324` points to `b39bd324`.

**Change in `d9b9fe72`.** A version 2 custom game's optional `combat.damage.targetScale` selects a number or name from the defender. Its optional `combat.damage.resolve` calculates the amount for this hit using the existing formula language. The game chooses the units, ratio, rounding and exceptions. Games without these formulas keep their previous behavior. Existing agent tools and sheet buttons call the same host action. No campaign format change was needed.

| Evidence | Result |
|---|---|
| Echo Steps, GM and Chrome player | Eleven sheet rolls matched the prewritten amounts on both seats. The first converted 3 to 30. Half, undo and restore gave 15, 0 and 30. Two separate 6s caused no wounds. A single 10 caused 1. A Bridge action bypassed the threshold for that action alone. |
| Saved state and fresh join | The host record, tracker, both sheets and save on disk agreed on 37 dot wounds and 11 ring wounds. After leaving and rehosting, both seats recovered the same values. A roll of 19 added 1, then 19 after the GM changed the target's band. |
| Additional host cases | Mixed targets, NPCs, misses, deferred cards, a different defender on a card, repeat presses, manual damage and healing passed. Invalid formula results left the affected target's wounds unchanged. Ward Glass rounded 7 up to 4 after halving it, then spent two pools. |
| Three numeric units | In an additional run, Orbits Trial used unit sizes 1, 3 and 10. All 180 source, target and die combinations matched an independent count by repeated subtraction. Every running wound total matched. The test is now part of `npm run universal-ruleset`. |
| Regression checks | `npm run check:project -- --desktop` passed 93 of 93 checks including the two new checks. Separate runs of `npm run universal-ruleset`, `npm run combat` and `npm run coverage` passed. Coverage included 12 manifests, 15 campaign rulesets and 82 components. |
| Creator and player reference | Rebuilt the offline creator guide, wiki and both in-app help books. `npm run docs:check` checked 31 wiki pages and both books. The three positive test packs passed `kpack:check` and `pack-lists`. They contain rules only and have no cover images, so the pack checker warned about missing thumbnails. |

**Limits.** This verifies custom attack damage and live cards in disposable campaigns. Only the documented cases were tested. The Rifts pilots establish behavior for the tested mechanics only. Older hosts may ignore the new fields. Repeat a cross-scale hit under Priority 6 before relying on an installed build. Desktop checks used the isolated Electron 40.10.2 runtime with software rendering and sandboxing disabled only in those test processes. The player used Chrome 158.0.8127.109. Production Electron 45.2.1, MVTT's sandbox settings and Windows permissions stayed unchanged. No real campaign or installer was modified.

## Release scope for books

**Priority 5, December 12.** The owner moved PDF conversion out of the VTT release scope. A separate project can resume the converter work and its existing evidence. Conversion accuracy remains unverified. Preserve the original priority numbers and exclude conversion completeness from release readiness and the VTT re-audit. Valid KPACKs still need to load, execute their rules, enforce permissions and reopen correctly.

## Installation and campaign compatibility

**Priority 6, December 12.** Initial checks used synthetic data only. The installed and source versions both report 1.3.8. Their campaign modules differ. The local setup file matched the 489,112,901-byte size and SHA-512 in `release/latest.yml`. This identifies the existing artifact. It does not establish that it contains the later source changes.

| Check | Result |
|---|---|
| Previous writer | The campaign module in the installed app archive matched the unpacked release byte for byte. Used a copy of that module under Node to create three disposable campaigns labeled D&D 5E, Traveller and Rifts. These are storage tests with synthetic records. |
| Upgrade and first save | Current source at `b33f38f1` opened all three, preserved ruleset, owner, skills, chat, map and active book metadata, and reopened the edited wounds and combat round together. Old and new ZIP exports imported with distinct campaign IDs, matching state, adventure bytes, picture and map files. |
| Recovery | Restored both the old and current manual backups in each trial, including the adventure, map and asset files. The previous module reopened a separate pre-upgrade copy. Hash comparisons confirmed that both original and rollback trees stayed unchanged. Only the compatible pre-upgrade snapshot was used for rollback. |
| Regression checks | `node scripts/check-campaign-files.mjs`, `node scripts/check-saving.mjs`, `node scripts/check-pack-play.mjs` and `node scripts/check-damage-scales.mjs` all passed on the current source. |

**Reproduction.** Using fresh temporary folders, load `electron/campaigns.cjs` from the installed archive as the old writer and use the checkout as the new reader. Set a character to 3 wounds and its skill to 45. Save a matching tracker row, create a manual backup and export. Keep two separate copies. In the trial, open the old save, import the old ZIP, change wounds to 6 on both records and advance the round. Save, reopen, export, import and take a new backup. Change the bundle and supporting files. Restore the two backups in turn and check each against the corresponding state. Use the other copy with the old reader. The SHA-256 fingerprints below distinguish the modules.

- Installed and unpacked 1.3.8 campaign module `550155d17c55167210d764d1d696d46eddb804ca920f0b223ebbf651daab92c5`
- Current source campaign module `80593870a072fd916b6c321fa32212aa2ad908b32639a87f3f750d3f37a8ff5c`

**Follow-up on existing saves.** All 10 campaign trials across eight rulesets passed on copies, covering 24,567 records. Nine used current save files. One used the latest backup because the campaign had a hosting lock. Compared state and records with the old reader, saved and reopened each trial, restored a manual backup after a temporary edit and checked ZIP export and import. All 47 historical backups also passed a separate read, save and reopen comparison. The campaign index and all 122 original files read matched their initial hashes.

**Packaging and updates.** The previous setup and installed application contained identical application archives. The current production build with Electron 45.2.1 produced an unpacked application and a verified compressed payload. The new archive passed six Node checks, loaded all 45 game packs and opened 4,227 indexed pages. Its remaining KPACK is a dice example. A loopback feed served the existing setup to the packaged updater with a simulated starting version of 1.3.7. The updater rejected a damaged response, accepted the complete file on retry and blocked downloading and installing during hosting. No installation was started.

**Protection in `bb110364`.** Reproduced Settings accepting the program directory as a content folder. Settings now rejects it and its descendants. Setup checks the previous and chosen content folders, preserves the older Documents fallback and hands registered upgrades to electron-builder. Removal of an unregistered legacy copy is opt-in. A failed uninstaller aborts the operation. Removed the separate recursive deletion of the old directory. The [test record and Windows checklist](windows-upgrade-checks.md) distinguish the automated checks from the installer source review.

**Still open (as of Dec 12).** In the restricted Codex runner on Dec 12, `makensis.exe` and Playwright against the packaged UI could not run. All native Electron `45.2.1`, `makensis.exe`, packaged UI, 3-hour Game Night, and physical older-laptop checks were completed outside that runner on December 13 (recorded immediately below).

## December 13, 2026 — Native Electron 45.2.1, NSIS, 3-Hour Game Night, Physical Laptop & Re-Audit

Executed natively on the development workstation (outside the restricted Codex sandbox) using the pinned **Electron `45.2.1`** runtime (`sandboxed: true`, hardware GPU acceleration enabled), native **`makensis.exe` (`nsis-3.0.4.1`)**, **Chrome `158`**, and the owner's physical older laptop (**4-core · Intel(R) HD Graphics 520 · `1366 × 768`**) over real LAN. All local commits were fast-forwarded into primary `F:\Kraken VTT Web\.git` (preserving `backup-before-dec13-sync` at `d6ed26b1`) and synchronized identically with `F:\workspace\mvtt-gui-dec11\source.git` through `b1e9480e`. No live campaigns in `%APPDATA%\kraken-vtt`, `C:\Program Files\Maelstrom VTT`, or released `release/Maelstrom-VTT-Setup.exe` (`1.3.8`) were modified.

### Tests Performed & What We Found

| Test Suite / Check | Environment | Result | Concrete Findings & Fixes |
|---|---|---|---|
| Full desktop project suite (`npm run check:project -- --desktop`) | Pinned **Electron `45.2.1`** (`sandboxed: true`, hardware GPU) | **94 / 94 passed** (`3m 59s`) | Closed the December 12 Electron `40.10.2` / `--no-sandbox` verification gap completely. Fixed a real-desktop window z-order focus quirk in `scripts/check-damage-scales-ui.mjs` (`fde9d706`). |
| Packaged `.exe` UI suite (`verify-clean-install`, `check-damage-scales-ui`, `check-saving-ui`, `check-item-rejoin-ui`, `check-startup-ui`, `check-memory-ui`) | Packaged `release/candidate-p6/win-unpacked/Maelstrom VTT.exe` (`45.2.1`) + Chrome `158` | **6 / 6 passed** | **Bug #1 (`fde9d706`, `electron/books.cjs`):** `verify-clean-install.mjs` caught a 2-second folder-stat throttle that hid a newly dropped `.kpack` right after leaving a campaign. Fixed `books.list()`, `books.files()`, and `releaseBooks()` to re-stat folder mtimes immediately while keeping parsed caches intact. Packaged startup hit `599 ms` launcher / `244 ms` login (`250,806` B gzipped) / `1,988 ms` player map; memory exited with `0` blobs and `0` workers across 5 rehosts. |
| Packaged updater UI & IPC folder protection (`verify-updater-ui.mjs` + `pickContentRoot()`) | Packaged Electron `45.2.1` `.exe` | **Passed** | Loopback `99.0.0` feed showed update notice on start screen, hid notice and refused download while hosting (`1` check total), downloaded & verified SHA-512 on return to start screen. `pickContentRoot()` accepted safe non-ASCII sibling (`Maelstrom VTT Content Café`) and blocked `$INSTDIR`, `resources`, uppercase/trailing-slash variants, and a **real Windows NTFS junction** into `win-unpacked\resources`. |
| Native NSIS macro & installer trials (`scripts/check-nsis-native.mjs` + `electron-builder --win nsis`) | Real **`makensis.exe` (`nsis-3.0.4.1`)** on Windows | **14 / 14 passed** + full candidate `.exe` compiled cleanly | **Bugs #2–4 (`5c29045e`, `build/installer.nsh`):** Executing real `makensis.exe` caught three severe installer defects: (1) NSIS built-in `GetFullPathName` returns `""` for non-existent directories, causing `"\" == "\"` and **aborting every brand-new clean Windows install**; (2) future subfolders inside `$INSTDIR` and real NTFS junctions bypassed `CheckContentLocation`; (3) ANSI `FileRead`/`FileWrite` corrupted non-ASCII paths (`Café`). Fixed all three with Win32 `kernel32::GetFullPathNameW`, `CreateFileW` + `GetFinalPathNameByHandleW` (walking up ancestors), and `CP_UTF8` `ReadUtf8FirstLine`/`WriteUtf8File`. |
| Real campaign visual & asset upgrade trial | Disposable copy of `Castle Zagyg Campaign` (`Castles & Crusades`) in packaged Electron `45.2.1` | **Passed** (`20 / 20` images, `0` errors) | Loaded `59` books (`7` active), `7` combat entries, *The Outs Inn* (`97` walls, `1` token, Dry Parchment theme), and passed Save → Leave → Rehost identically. Original `%APPDATA%\kraken-vtt\campaigns.json` SHA-256 stayed byte-identical. |
| **3-Hour 6-Seat Simulated Game Night** (`scripts/check-game-night.mjs`) | `1` packaged Electron `45.2.1` GM + `4` isolated Chrome `158` players + `1` packaged Electron `45.2.1` player (Castles & Crusades) | **Passed (`180.73 min`, `0` errors)** | **Bug #5 (`92a6211a`, `src/table/mapTiles.ts`):** First attempt stalled at minute 72 (cycle 664) on Chrome player `Dara` when a tile worker hung after Level 1 (`data-ready="false"`). Added a 20-second stall watchdog falling back cleanly to `<img>`, `{ willReadFrequently: true }` + canvas zeroing in `finally`, retired-job skip, and cached `done` listener notification. Full 3-hour rerun completed `1,662` cycles, `331` combat rounds, `11,634` moves (median `104 ms`), `553` tiled `2304 × 2048` map switches (median `333 ms`), `3,324` 3D dice rolls (median `400 ms`), `1,246 / 1,246` disconnects recovered, `2` automatic 60-min journal compactions (`3.4 MB → 1 KB`), and full Save → Leave → Disk → Rehost → Rejoin. Full telemetry in [game-night-2026-12-13.md](game-night-2026-12-13.md). |
| Controlled 3-hour Tab memory A/B profiling | Electron `45.2.1` `memory-infra` trace + 66-cycle CDP A/B | **Root-caused (`d92034eb`)** | Explained why `GM Tab` (`195 → 766 MiB`) and `EP Tab` (`108 → 857 MiB`) climbed during the 3-hour stress harness while JS heap (`25.6 → 26.1 MiB`), GPU, blobs, and workers stayed flat: without CDP `Network.enable`, Tab memory decelerated cleanly (`94.4 → 118.8 → 128.9 MiB`, dominated by bounded `cc/image_memory`); enabling CDP `Network.enable` added `+15.0 MiB` of pure WebSocket inspector metadata in just 60 cycles (under `394,644` inspected WS frames over 3 hours). |
| **Priority 7 Physical Older Laptop Benchmark** (`scripts/check-laptop-p7.mjs`) | Physical **4-core · Intel(R) HD Graphics 520 · `1366 × 768`** (`1366 × 585` Chrome `158`) over real LAN (`192.168.1.44:47300 → 192.168.2.40`) | **Passed (`54–57 FPS`, `0` errors)** | Warm LAN login `298 ms` (`250.9 KB` gzipped JS), first `2304 × 2048` map `1,184 ms`, idle map `55.9 FPS`, pan/zoom `54.1 FPS`, rain + dual 3D dice rolls `56.5 FPS`, 3D Dice Picker `56.9 FPS` with **`174 ms`** max main-thread block (eliminating the previous 20+ second freeze!), and flat **`17.22 MiB`** JS heap / `0` workers after 3 maps + 15 s idle. **Bug #6 (`b1e9480e`, `src/desktop.css`):** Caught `.cc-sheet` and its vertical tab rail overflowing past the bottom border of a `461 px` window over the Quick Slots bar because three `:has(.cc-sheet)` rules forced `overflow: visible`. Fixed and visually verified on the physical laptop ([laptop-p7-2026-12-13.md](laptop-p7-2026-12-13.md)), then rebuilt `release/candidate-p6/Maelstrom-VTT-Setup.exe`. |
| Windows Sandbox P6 acceptance script (`scripts/run-sandbox-p6.mjs`) | Windows 11 `Containers-DisposableClientVM` | **Staged (`01fab26e`)** | Windows Sandbox optional feature enabled and awaiting the next convenient PC reboot; `.wsb` runner ready to verify clean install, non-ASCII path, shortcuts/registry, keep-data uninstall, `1.3.8 → candidate` upgrade, and live NTFS junction abort in an isolated VM. |
| **Priority 9 Final Re-Audit** | All 10 scorecard categories | **9.0 / 10** | Recorded in [reaudit-2026-12-13.md](reaudit-2026-12-13.md). |

## Where the work is recorded

The working tree is `F:\Kraken VTT Web`. Both the primary repository (`F:\Kraken VTT Web\.git`, with safety backup branch `backup-before-dec13-sync` at `d6ed26b1`) and the local checkpoint repository (`F:\workspace\mvtt-gui-dec11\source.git`) are synchronized to the same HEAD (`b1e9480e`). No installer was published to GitHub. No real campaign was used as a write target.

The save changes are in `0817e764`. The branch `mvtt-saving-start-6cccb06b` points to the state just before them. Checkpoint an active campaign with **Save now**, leave normally and keep a backup before testing any older code. A version from before this change cannot replay the journal.

### History by area

| Commit | Change |
|---|---|
| `be4fc083` | Baseline checkpoint for the GUI, rules and map work |
| `be847948` | Manual character sheets, shared ruleset handlers and per-seat map streaming |
| `69161235`, `dd88eebc` | Independent PDF conversion procedure and automatic definition of unlisted games |
| `3cf5e086`, `b6130359`, `68beb83f` | Local extraction, terminology, layout and numerical cross-checks, book job management and play evidence |
| `3928e70f`, `e68c5550` | Pack defaults, repeated dice and optional character creation, with examples and help |
| `f2c84275`, `1e1643f5` | Separate host services, agent tools, Map Studio operations, and map data validation |
| `66ddb64e` | Player sight performance with reference comparisons |
| `1e5d58a6`, `e6d0945c`, `9d0efce5` | Combined regression runner, packaged example, two character creation paths and re-audit |
| `2ff843c0`, `cc6b6488` | Desktop layout, small settings windows and combat previews |
| `3edefc78`, `257b18b2` | Module boundaries for tabletop, desktop, session, wizards, book windows and records |
| `6cccb06b` | Dice bounce at all four window edges, projection, resizing and overlapping rolls |
| `0817e764` | Campaign priorities, durable incremental writes, replay, settings, backups, help and tests |
| `b24dfe9b` | Item confirmation after a disconnect, targeted healing, two-player tests and player help |
| `7003d9b6`, `bae847cc` | Map, book, dice and audio resource lifetimes, rehosting, undo memory and six regression checks |
| `f72559a0` | Reuse built-in artwork and scene images, free launcher canvases and measure native renderer memory |
| `1cfc222a` | Record independent Windows launch checks and close Priority 1 on the development PC |
| `e97298ac`, `33bfd7fa` | Preserve the original startup fixture, split the launcher and optional windows, test loading and recovery |
| `db5d91e1`, `ce14040d` | Record startup results, separate renderer and host responsibilities, verify feature owners and renderer imports |
| `b39bd324`, `30dde17d`, `d9b9fe72` | Record component ownership, reproduce the damage scale gap, then add per-target formulas, examples and regression checks |
| `11ef78bb`, `bb110364`, `4f37b824` | Separate conversion work, check previous saves, protect content locations, test updater hosting/retry behavior and record Windows checklist |
| `fde9d706` | Verify Electron `45.2.1` (`94/94` desktop suite + `6/6` packaged `.exe` UI checks), compile NSIS candidate, fix `electron/books.cjs` pack hot-drop stat throttle, fix `check-damage-scales-ui.mjs` z-order focus, and add 6-seat Game Night harness |
| `92a6211a` | Fix `src/table/mapTiles.ts` tile-worker stall watchdog and record passing 3-hour (`180.73 min`) 6-seat Simulated Game Night on packaged Electron `45.2.1` |
| `5c29045e` | Fix 3 native NSIS bugs in `build/installer.nsh` (clean-install false abort, NTFS junction & future-subdir bypass, ANSI/UTF-8 path corruption); pass 14/14 `check-nsis-native.mjs`, packaged `verify-updater-ui.mjs`, and `Castle Zagyg` visual upgrade trial |
| `01fab26e` | Add automated Windows Sandbox Priority 6 acceptance runner (`scripts/run-sandbox-p6.mjs`) |
| `d92034eb` | Record controlled 3-hour Tab memory `memory-infra` A/B proof and Priority 9 10-category re-audit (`docs/reaudit-2026-12-13.md`) |
| `b1e9480e` | Complete Priority 7 physical older laptop LAN test (`Intel HD Graphics 520`, `1366 × 768`, `54–57 FPS`), catch & fix `.cc-sheet` small-screen overflow in `src/desktop.css`, rebuild `release/candidate-p6`, and update re-audit to `9.0 / 10` |

Use these read-only commands in PowerShell to inspect any change or get the full list of affected files.

```powershell
$history = 'F:\workspace\mvtt-gui-dec11\source.git'
$project = 'F:\Kraken VTT Web'
git --git-dir=$history --work-tree=$project log --oneline d6ed26b1..main
git --git-dir=$history --work-tree=$project diff --stat d6ed26b1..main
git --git-dir=$history --work-tree=$project show 0817e764
```

## Saving and recovery

The host owns the schedule. **Settings > Campaign > Saving & Recovery** exposes six per-campaign controls. The same controls are available through `kraken_campaigns`. Immediate protection for permanent edits, normal-exit saving, the failure warning and last-save display are always enabled. The default time for story and book editing is five seconds after typing stops, with a 30-second maximum for continuous edits.

| Change or operation | Default |
|---|---|
| Character and inventory changes, creation, deletion, applied settings | End of the synchronous host action |
| Combat tracker and linked combat changes | 2 minutes |
| Editing a map | 2 minutes |
| Ordinary table activity, tokens, doors, rolls and chat | 10 minutes |
| Merge the journal into the paired snapshot | 60 minutes after activity begins, or earlier for a large journal, explicit save or normal exit |
| Starting and scheduled backups | At Play and every 60 minutes after changes |
| Automatic backup count | 10, manual copies preserved |

An update writes the changed record as one complete row. It does not rewrite the whole catalog for every field. Mutations in the same synchronous action can be committed together. A multi-step workflow separated by network requests can have multiple commits. An earlier checkpoint can include related outstanding changes. Transactions are checksummed and synced to disk. Replay ignores an unfinished final line, rejects damaged complete lines and skips a journal already incorporated into a newer generation. Map and table files remain subject to their configured delay. A disk error keeps pending state in memory, warns the GM and schedules a retry. If the primary save fails on exit the host attempts a separate recovery copy, which also needs writable disk space.

## Before and after

A disposable copy of the Castle Zagyg campaign data contained 3,344 records. The workload used the existing 54,495-byte character row. The original save scheduler and writer came from `6cccb06b`. Both versions received 120 table changes, 40 combat updates and 30 character edits over ten simulated minutes with a five-second gap between steps. Each run ended with an explicit full save and a readback of the edited character and table. Three runs per version used the same starting files. Times below are medians across the three runs.

| Measurement | Before | After |
|---|---:|---:|
| Campaign bytes written before the final save | 400,419,941 | 1,794,016 |
| Campaign bytes including the final save | 412,799,840 | 14,174,001 |
| File writes and syncs including the final save | 153 each | 37 each |
| Process CPU time including the final save | 3,093 ms | 109 ms |
| Slowest active workload step per run, median | 101.1 ms | 1.8 ms |
| Final forced save, median | 94.2 ms | 97.9 ms |

This workload reduced campaign file bytes by **99.55% during play** and **96.57% including the final save**. The final save still writes a complete snapshot. The initial small test character gave a smaller journal than the actual sheet. The comparison counts application file payloads and sync calls on an accelerated clock. It excludes physical drive wear, operating system caching, the initial backup, Electron rendering, unrelated files and hourly backup costs. Host timing is not a frame-rate measurement.

## Verification and remaining limits

- The combined build and test run passed 80 of 80 entries. The two saving checks are part of that run. Campaign files, the saving test and the Electron walkthrough passed again after the retention adjustment.
- The forced-termination test stops a disposable Node host after an inventory transaction, then checks character and shop changes and deletion. The tests also cover torn and corrupt entries, stale generations, duplication, restore, deadlines, idle operation, failed writes, retry and normal exit.
- In Electron, the GM changed intervals, reset defaults, triggered a blocked journal write, saw an alert, restored access, saved, left and hosted again. The reopened record and the first backup both included the recovered edit. No physical power interruption was performed.
- The wiki, offline guide and both in-app help packs were rebuilt. Checks passed on 31 wiki pages and both guides. Generated site and pack outputs are ignored by Git and can be regenerated from the tracked sources.
- The desktop tests used isolated profiles, Electron 40.10.2, software rendering and sandboxing disabled for the test processes. See [Windows launch checks](#windows-launch-checks) for the subsequent startup verification. Installer upgrades and physical laptop tests remain unverified.
- A project check should be run with access to the local C&C book used by the existing character fixtures. Run the GUI checks one at a time.

```powershell
node scripts/check-saving.mjs
node scripts/check-campaign-files.mjs
npm run check:project -- --desktop
npm run docs:build
npm run docs:check
```

## Multiplayer checks on December 12

The checkpoint before this work is `d2f8f56b`, also named `mvtt-before-item-reconnect-d2f8f56b`. Commit `b24dfe9b` contains the implementation, automated checks, player wiki and GM guide. The earlier save archive predates this work.

Cards, Supplies and drag actions now share one pending use per character and inventory row. The card flashes only after the host confirms the action. Dragging a healing item to a map token now sends that token as the target. The host still applies the active game’s rules. The reconnecting client waits for seat acceptance before sending table actions.

If a connection drops, the open tab checks the interrupted uses when the GM’s table accepts the seat again. Each check refers to a random request ID. The host keeps up to 512 recent IDs as seat-specific hashes in memory and checks up to 32 per rejoin. No additional campaign writes are needed. A successful check produces a private confirmation. If the outcome is unknown, the player gets a warning to check Supplies and chat. The browser never replays the action automatically.

| Short test | Observed result |
|---|---|
| Reply held after the inventory changed | The player could not spend the same stack again while waiting. The success animation waited for the reply. |
| Connection lost before delivery | Five potions remained. A warning appeared on rejoin. |
| Reply lost after the host applied the action | Four remained. Only the returning player got the confirmation. |
| GM disabled consumables | The player saw the refusal. Four remained. |
| Rowan dropped a potion on Mira’s token | Mira healed, Rowan’s wounds stayed unchanged and three potions remained. |
| GM transferred ownership, stopped sharing the map and advanced the turn during a disconnect | The other player stayed connected. The returning player saw the new turn and lost the private sheet and map. Sharing the map and returning the character restored the correct token controls. |
| Supplies request deliberately delivered twice | The host refused the duplicate. Two potions remained. The card and Supplies controls both unlocked after confirmation. |

The combined build and test run passed **82 of 82** checks. The new desktop test ran in about 16 seconds on a disposable D&D 5E campaign with one Electron GM and two Chrome browser contexts. The source build ran with Electron 40.10.2, software rendering and the Electron sandbox disabled only for the test processes. The restricted runner reported a directory access error on 45.2.1. No Windows permissions were changed. Documentation checks passed for 31 wiki pages, the offline guide and both in-app help packs.

The confirmation cache is temporary. Rehosting, reloading the browser or aging out of the cache can prevent confirmation. The tests cover live reconnects on this computer. The physical laptop checks remain deferred. **Leave the three-hour session simulation for the last test.**

To repeat the short checks from the project directory, run these commands in order. The desktop test needs Chrome.

```powershell
npm run build
npm run session:items
npm run session:items-ui
```

## Memory and resource investigation

The local checkpoints are `7003d9b6` and `bae847cc`, following `223095ba`. The rollback branch is `mvtt-before-memory-223095ba`. All measurements below used disposable campaigns or generated fixtures. No change to save intervals, campaign file formats, rulesets, image resolution or the number of undo steps was required.

| Workload | Before | After |
|---|---:|---:|
| Read four 16 KiB pictures from four archives with 8 MiB of unrelated data each | 33,589,050 bytes read | 296,142 bytes read |
| Array buffers retained in the picture test after garbage collection | 33,687,354 bytes | 98,304 bytes |
| Map resources left per window after eight map switches and leaving | 37 blob URLs and one worker | Zero URLs and zero workers |
| Peak renderer texture count during 24 d20 colour changes | 500 | 180 |
| Renderer textures after removing all dice in the colour test | 500 | 160 cached, then zero on disconnect |
| Two closed tables sharing an art source | Two art listeners and two late book lookups | Zero of each |
| Extra JavaScript heap for 50 edits on a 4,096-wall map | 31.6 MiB | 1.4 MiB |
| Time to record those 50 edits | 122 ms | 28 ms |
| Time to undo all 50 edits | 72 ms | 150 ms |

The undo comparison uses medians from five paired runs of the old and new map code. The new version stores blocks of up to 128 rows and reuses unchanged blocks. It parses them at undo time, adding about 1.6 ms per undo on this fixture. The test restores all walls, checks the labels at each step and exercises rollover beyond 50 changes. Large edits that change every block or edits across many scenes can still use more memory. The figures measure different allocations and cannot be added together as total RAM savings.

### What changed

- Book media now comes from the requested ZIP entries. The host retains at most 512 pictures or 64 MiB of picture bytes, whichever comes first. Larger media bypasses the cache. A 65 MiB simulated movie was read twice without evicting the smaller pictures. A synthetic ZIP64 fixture exercises the extended entry and directory offsets. On shutdown the host releases opened books and converted records while keeping the lightweight catalogue.
- Map views of the same image share a job. Closing the last view cancels unfinished work. Failures release partial tiles. A worker reuses one canvas and skips tiling small images. The cache targets four maps and 48 MiB of compressed tiles. Mounted views keep their images until released. A late video still cannot recreate a discarded URL.
- Dice faces, shells, inclusions, painted finishes and pack pictures use bounded caches. A die being rendered keeps its resources until removal. A held die had identical rendered pixels before and after the colour changes. Two glass dice sharing a crystal kept it until both left the scene. Cache eviction can require another read or render on a later visit.
- Closing a table removes art and shelf callbacks and cancels queued book loading. The next host operation waits for the previous shutdown. With a deliberately slow connection, the earlier code let a late shutdown release the next campaign's saver and lock. The test now saves another map after rehosting and reopens it.
- The test harness waits for UI locators without retaining element handles. A heap snapshot traced a separate apparent increase of about 960 nodes per visit to the automation retaining old DOM trees. That increase is excluded from the product results.
- Each completed roll clears its fallback timer. Deferred updates share one deadline for the active batch. Replacing the dice renderer completes outstanding results once, while disconnecting discards them. Closing the effects layer cancels effects waiting for dice and releases its WebGL context. Leaving also cancels delayed sounds. A 100-roll test with a controlled clock left zero timers.

### Verification and remaining limits

The fresh source build and **88 of 88** project checks passed. The six new checks cover archive reads, tile job lifetimes, undo history, host cleanup, WebGL dice and the GM/player interface. Additional checks for walls, selection, map links, tiles, sounds, door sounds and sound packs passed. The optional installed Fantasy Grounds module in the tile check was absent from its isolated profile.

- The desktop test opens Settings six times, switches eight 2,304 × 2,048 maps, clicks Undo in the GM editor, verifies the label disappeared from both views, leaves, then rehosts five times in the same window. It uses a loopback Chrome player for the first session. The initial campaign and rehosted campaign are disposable.
- The full suite used Electron 40.10.2 with software rendering. Separate 40-visit runs used the same runtime with accelerated rendering enabled and disabled. The dice test used Chrome with software WebGL. Sandbox disabling was confined to the test launches. The [Windows launch checks](#windows-launch-checks) cover startup on 45.2.1.
- The maps used simple generated images. The byte limit was tested separately with simulated 30 MiB levels. A finished map can remain cached for quicker reopening. Exiting the table released all observed map blob URLs and workers on both sides.
- On 40 consecutive map changes in one accelerated session, the GM's DOM held at 946 nodes and 668 listeners from map 15 through 40. Renderer private memory rose from 96.6 to 105.5 MiB over that interval. The GM's JavaScript heap moved from 13.7 to 13.9 MiB after forced collection.

| Rapid GM rehosts in one window | Visit 2 | Visit 20 | Visit 40 |
|---|---:|---:|---:|
| Accelerated renderer private memory | 106.6 MiB | 125.2 MiB | 145.8 MiB |
| Software renderer private memory | 124.0 MiB | 145.6 MiB | 164.5 MiB |
| Software renderer working set, including shared pages | 387.2 MiB | 706.3 MiB | 762.7 MiB |
| Accelerated empty-table control, renderer private memory | 99.3 MiB | 119.1 MiB | 138.6 MiB |

**Initial finding.** The accelerated renderer gained 39.2 MiB of private memory between visits 2 and 40. An empty campaign without a map on those repeat visits gained 39.3 MiB. The GM heap in the map run moved from 13.3 to 14.5 MiB. The software working set largely levelled off after visit 25, but private bytes continued rising. Working set includes shared memory. The increase also appeared in a separate 60-visit empty-table run without forced collection on each visit. The follow-up below separates several causes.

These were rapid host and exit cycles on one machine. The empty-table control, the 40 continuous map switches and the first software comparison were diagnostic variants of the short GUI test. The accelerated rehost run was repeated after the final dice and sound cleanup. The source build reports Vite's large chunk warning. **The three-hour simulation remains on hold for last.** Track private memory of the renderer, GPU and host alongside heap, DOM, workers and active assets during that run. Check whether memory keeps rising during repeated play at one table and whether it settles during a quiet interval. Physical laptop testing remains deferred.

Run the short memory checks from the project directory with Chrome installed. The second command runs the complete suite including those checks. For the longer rehost comparison, set `MVTT_MEMORY_VISITS` to `40` for the memory command. The default is five. These commands do not launch the three-hour simulation.

```powershell
npm run check:memory
npm run check:project -- --desktop
```

## Renderer memory after 200 table visits

The local code checkpoint is `f72559a0`. The rollback branch `mvtt-before-retention-fb31c1f2` points to `fb31c1f2`. Tests ran from the source build on December 12, 2026 using disposable profiles, generated maps and loopback connections. No campaign data, saving frequency, dice behavior or game rules changed.

### Findings and changes

- Chromium repeatedly loaded the same table decal, wallpaper and launcher pictures. The previous table decal URL included a fresh seat token on each visit. Blocking just the decal stopped the repeated 384 KiB allocation. Disabling the three types of artwork in a diagnostic build cut native buffer growth from 7.17 to 0.44 MiB over ten transitions. Separate controls for dice, audio, books, map layers and campaign restoration still showed growth.
- The local GM now looks up shipped artwork in a build-time index. The renderer remembers at most six launcher scenes, two wallpapers and two decals as they are used. The normal host routes still supply player and library images. The GM and browser player both decoded the same picture dimensions when switching between bundled and imported assets and back, including names with spaces, ampersands and subfolders.
- Network inspection itself retained extra copies of local map responses. In a separate 25-visit test with a 1.84 MB PNG and no Playwright, enabling only the Chromium network inspector raised the final buffer reading from 17.6 to 74.3 MiB. After the change, the same comparison gave 17.6 and 17.8 MiB. Local scene publishing, token art, preloading, Map Studio and tile generation can read the original immutable Blob. Revoking its URL drops the app's reference. This removes a redundant read and a measurement artifact. The 56.5 MiB difference is specific to the inspected run.
- In an explicitly hidden window Chromium held onto detached screens while no frame was presented. The old launcher canvas used about 4.67 MiB each time. At visit 10 its canvas counter went from 51.4 MiB before cleanup to 4.7 MiB after. A departing launcher now cancels the animation and sets its canvas to zero dimensions. Old DOM objects could still await the next paint. Showing the window without taking focus left just the current launcher canvas.

### Matched GUI comparison

Both runs used one accelerated Electron 40.10.2 renderer throughout. An Electron GM and a Chrome player exercised settings, eight 2304 × 2048 images, sharing and undo. The GM then hosted and left a separate campaign 200 times, restoring the same map after visit 2. The test collected JavaScript garbage at each sample. All 200 exits in both runs had zero tracked map workers and zero live map blob URLs.

| Checkpoint | Baseline private MiB | Updated private MiB | Baseline native buffers MiB | Updated native buffers MiB |
|---|---:|---:|---:|---:|
| Visit 1 | 95.6 | 92.2 | 13.8 | 12.0 |
| Visit 25 | 133.5 | 108.8 | 36.5 | 13.4 |
| Visit 50 | 157.1 | 114.9 | 56.2 | 15.7 |
| Visit 100 | 205.3 | 125.3 | 95.4 | 18.7 |
| Visit 200 | 292.2 | 140.7 | 172.5 | 24.4 |
| After 12 seconds idle | 289.8 | 139.2 | 170.0 | 23.2 |
| Five seconds after simulated critical pressure | 286.9 | 137.4 | 169.2 | 23.2 |
| After another 65 seconds | — | 140.5 | — | 23.3 |

Growth in renderer private memory dropped by about 75%, from 196.5 to 48.4 MiB using unrounded readings. Native buffer growth fell by about 92%. The updated JavaScript heap rose from 13.3 to 16.3 MiB. Chromium's compositor image estimate climbed to 476.8 MiB and then fell to 10.5 MiB during cooldown. The GPU process fell from 947.9 to 321.6 MiB of private memory over that interval. These counters overlap. Adding them would overstate RAM use. The compositor figure is an estimate of cached images, not a physical VRAM reading.

### Independent verification

I repeated 200 visits in a visible Electron 40.10.2 window with Playwright absent and network inspection off. This control used the local agent commands and a generated map, checked that the map finished tiling on every visit and sampled Chromium through Electron's debugger. The window was visible and unminimized at every checkpoint. This run used a single GM, no player, periodic garbage collection and no simulated pressure. It helps distinguish retained resources from inspector overhead. Its starting footprint differs from the matched two-seat test.

| Checkpoint | Renderer private MiB | Native buffers MiB | JS heap MiB | Canvas elements | Image elements |
|---|---:|---:|---:|---:|---:|
| Visit 1 | 73.3 | 10.2 | 10.1 | 1 | 17 |
| Visit 25 | 109.3 | 10.6 | 11.8 | 1 | 21 |
| Visit 50 | 113.8 | 10.0 | 11.8 | 1 | 21 |
| Visit 100 | 120.4 | 10.6 | 11.9 | 1 | 21 |
| Visit 150 | 115.5 | 10.2 | 11.9 | 1 | 21 |
| Visit 200 | 114.3 | 10.9 | 11.9 | 1 | 21 |
| After about 72 seconds idle | 116.9 | 9.8 | 11.5 | 1 | 12 |

The same renderer process served all 200 visits in each of the three main comparisons. In the independent run, the live Blink objects occupied 3.4 MiB at visits 1 and 200. From visit 25 through 200, listener counts stayed at 616 and DOM node counts ranged from 1,063 to 1,066 at the sampled checkpoints. Chromium's image estimate fell from 192.4 to 13.1 MiB during the final idle period.

**Assessment.** The independent run showed normal cache eviction and a higher steady memory footprint after startup. The repeated growth in artwork buffers did not continue. No unbounded native leak was demonstrated in this workload. Some renderer private memory remained allocated after idle, and the instrumented run still grew more than the independent control after warm-up. The results do not rule out a slower leak or one triggered by other activities. A hidden window can retain detached DOM objects until it paints again, even with the old canvas surfaces released.

The full project suite passed **88 of 88** checks on the final source, including the new canvas, artwork routing and scene resource assertions. The suite used Electron 40.10.2 with software rendering. A separate accelerated empty-table check on Electron 42.2.0 reduced the visit 25 buffer reading from 32.7 to 13.0 MiB. Electron 45.2.1 stopped at its directory access check in the restricted runner. No permissions were changed. Electron sandbox disabling was confined to the test launches. Vite still reports the existing large chunk warning. The three-hour simulation and physical laptop tests remain deferred.

### Repeating the instrumented run

Run from the project root in a fresh PowerShell session with a working Electron runtime. The default short check skips native traces and idle waits.

```powershell
npm.cmd run build
$env:MVTT_MEMORY_VISITS = "200"
$env:MVTT_MEMORY_PROFILE = "1"
node.exe scripts/check-memory-ui.mjs
```

The script prints the disposable profile path and emits JSON measurements. The optional profile mode writes allocator samples to that profile and simulates memory pressure through the test renderer's debugging session. It does not change Windows memory settings. The companion [measurement table](renderer-memory-2026-12-12.csv) contains the numerical checkpoints and both complete visit series. Blank cells mean the counter was unavailable or was not sampled. The extra controls were diagnostic runs outside the standard suite.

## Files in the saving change

Paths are relative to `F:\Kraken VTT Web`.

| Change | File |
|---|---|
| Updated | `AGENT.md` |
| Updated | `docs/gm-guide.md` |
| Updated | `docs/wiki/campaigns-and-backups.md` |
| Updated | `docs/wiki/settings.md` |
| Updated | `electron/agent/campaignTools.cjs` |
| Updated | `electron/backend.cjs` |
| Updated | `electron/campaigns.cjs` |
| Updated | `electron/mapState.cjs` |
| Updated | `electron/preload.cjs` |
| Updated | `electron/records.cjs` |
| Added | `electron/saving/journal.cjs` |
| Added | `electron/saving/saver.cjs` |
| Updated | `electron/table/bookPages.cjs` |
| Updated | `electron/tableServer.cjs` |
| Updated | `scripts/check-project.mjs` |
| Added | `scripts/check-saving-ui.mjs` |
| Added | `scripts/check-saving.mjs` |
| Added | `shared/save-policy.mjs` |
| Updated | `src/desktop.css` |
| Updated | `src/kraken.d.ts` |
| Updated | `src/setup/CampaignMenu.tsx` |
| Updated | `src/ui/CampaignWindow.tsx` |
| Updated | `src/ui/Desktop.tsx` |
| Updated | `src/ui/Settings.tsx` |
| Added | `src/ui/settings/SavingSettings.tsx` |
| Updated | `src/ui/settings/settingsSearch.ts` |
