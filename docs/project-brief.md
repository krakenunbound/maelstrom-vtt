# Maelstrom VTT project brief

**Windows desktop and browser project · Source version 1.3.8 · Reviewed December 13, 2026**

**Goal.** A GM can buy a book, bring it into Maelstrom, prepare a session and run it from a familiar desktop. A player can join from the app or a modern browser, make a character by hand or with guidance, and play on an older laptop. The table should combine the ease of use people value in Fantasy Grounds with the maps, sound, lighting and effects they enjoy in Foundry VTT.

**Current release work.** Priority 6 covers Windows installation, upgrades and existing campaigns. Verify that an upgrade preserves the chosen content folder and campaign data, and that a compatible backup can be restored. See the [compatibility checks](development-log-2026-12-12.md#installation-and-campaign-compatibility).

Use this brief for priorities and design decisions. The [development log](development-log-2026-12-12.md) records the changes, checkpoints and test results. The [earlier re-audit](reaudit-2026-12-11.md) explains how the outstanding work was identified.

## Why the project uses a desktop host and a browser

The GM needs local books, saved campaigns, backups and room to spread the map, notes and tracker across monitors. Electron provides that desktop workspace. A separate host process manages the campaign and decides what each player may see or change. That keeps hidden information on the GM's machine and lets players join without installing the desktop application.

The GM and players share a React and TypeScript interface. A shared sheet or map control can be improved in one place. The same choice means new effects must work within the browser and memory limits of the least powerful machine at the table. The design goal is to spend less time loading, transmitting and redrawing unchanged material while keeping the visual features.

Agent tools use the same host actions as the interface so automation respects player permissions and produces the same table results. A tool test can check the game state. A GUI test is still needed to catch a button that cannot be reached, a broken drag or a player who sees the wrong result.

## What success looks like at the table

A GM installs a valid core KPACK for a game Maelstrom has never encountered, selects the game and activates the book. A player joins, sees the right dice, creates a character, drags a skill onto the sheet and rolls it. The GM changes the rating, the next roll uses the new value, and both sheets reopen correctly after the session.

That single example tests two pieces of the project.

1. **The book supplies the rules.** A core pack can define the game in `game.json`. Supplements refer to that game. The book supplies records, sheet fields, available dice, roll formulas, starting values, optional creation steps and references back to the source. Two d6 tray slots and a rule for how to read the two faces are separate decisions.
2. **The engine applies the rules.** The host checks permissions, resolves actions and saves the result. The desktop, browser and agent tools should use the same host behavior. Shared code provides capabilities that different games can use. Existing built-in games also have ruleset-specific modules. Moving toward a common foundation is ongoing work.

**What we have proved.** In a clean test profile, installing the Rifts core pilot made the game selectable. A GM and browser player edited separate sheets and reopened them. A second pilot exercised a pack-defined dice tray and optional character wizard while keeping manual creation available. A fixed roll of 48 failed against 45 and succeeded after the rating changed to 50. That test matters because it shows the engine read the edited value.

## Release scope for books

**Priority 5 was removed from the VTT release checklist on December 12.** PDF extraction, OCR, transcription and book completeness belong to the converter. That work can resume in a separate project later. The existing pilots remain test fixtures. PDF conversion is excluded from MVTT release criteria and the final VTT scorecard.

MVTT still owns KPACK discovery, activation, dependencies, rendering, permissions, rules execution and saved state. Reproduce a suspected VTT defect with a small, valid pack. Compare the packed value with the result the GM and player see. For example, when a skill references the live sheet rating, editing 45 to 50 must change the next roll's target. A fixed value stored by the authoring tool belongs with that tool.

## Why the recent work mattered

| Decision | Problem it addresses | Evidence and trade-off |
|---|---|---|
| Keep one host in charge of the table | A browser player, desktop GM and agent can act on the same records. Each must see only what their seat permits. | The host filters map updates and checks actions. A two-player reconnect test confirmed that a repeated request spent an item once. The confirmation history is temporary. |
| Keep shared controls and separate responsibilities | A small edit to one giant component could change unrelated windows, rules or networking. | Table services, map validation, desktop windows and ruleset handlers now have clearer owners. Large orchestration files remain. Size alone does not establish a defect. |
| Save according to how costly a change is to lose | A player expects sheet edits to survive a crash. Writing the whole campaign on every token movement would be expensive. | The host journals character and inventory changes at the end of the action. Combat and map edits default to two minutes, ordinary table activity to ten. A crash can lose recent movement. The test workload wrote 99.55% fewer campaign bytes during play. Physical drive wear was not measured. |
| Release resources when a scene or window closes | Reopening tables repeatedly consumed more memory. Older machines have less headroom for artwork and effects. | Reusing images, releasing canvas storage and cleaning up workers reduced measured renderer growth by about 75% over 200 visits. An independent visible run held near 114 MiB at visits 50 and 200. A continuous evening of play remains a different test. |
| Measure performance with the same visuals and rules | Cutting effects or sending players the wrong visibility data would undermine the point of the optimization. | The sight calculation matched the earlier results at 48,675 test points. The five-seat streaming comparison sent about 39 KB instead of 3.25 MB for 100 updates on its fixture. Physical older-laptop testing (`Intel HD Graphics 520`, 4 cores, `1366 × 768`) passed at `54–57 FPS` with `17.22 MiB` flat heap and `0` errors. |

**Windows launch decision.** Claude independently launched the source with Electron 45.2.1 and the installed MVTT 1.3.8 on the same PC with normal sandbox settings. The startup failure was observed in the restricted Codex runner. Keep the existing Electron version, application sandbox and Windows permissions. Repeat the launch investigation if a normal desktop run reproduces the failure.

**Startup decision.** Load the tabletop as the GM chooses a campaign or the player enters the join form. Download the editor, optional windows and individual character wizards when opened. At a simulated 10 Mbps, the player saw the login form in 422 ms instead of 945 ms and the first map in 2.64 seconds instead of 3.29. On unrestricted loopback, the first map took about 2.38 seconds in both builds. Keep measuring the full path and first use when changing what loads. The [development log](development-log-2026-12-12.md#startup-and-resource-loading) records the slower individual steps too.

**Organization decision.** Keep related code together when different games use the same control. Split work with its own state or tests, such as starting a connection, editing a tracker row or restoring saved audio. The [feature index](feature-owners.md) now identifies a source export for every ID. The [development log](development-log-2026-12-12.md#component-ownership-and-dependencies) records what moved, what stayed together and how we checked it.

**Ruleset decision.** Let a book define how each hit converts to a defender's units. The original host applied 3 wounds where the fictional rules called for 30. The host now offers an optional calculation after the roll. The book supplies the units, ratio, rounding and exceptions. The [damage scale checks](damage-scales.md) cover two and three units, the GM and player views, and saved wounds. Check each real book's rules separately.

## What is left and why

**Priority 6 final Sandbox wizard check is the sole remaining item.** The checklist keeps the original numbering. Item 5 moved out of scope. The wider feature backlog lives in `todo.md`. Physical laptop testing (Priority 7) and the three-hour simulation (Priority 8) both passed on December 13, 2026.

| Priority and work | Status and rationale | Evidence or next check |
|---|---|---|
| **1. Windows launch — verified on the development PC** | The normal source and installed launches succeeded outside the restricted runner. | Claude reported that both stayed open and the source loaded the map page. Broader runtime coverage belongs with release verification in item 6. |
| **2. Startup and loading — completed on the source build** | Login JavaScript fell from 836,749 to 250,624 compressed bytes. The launcher and basic tabletop together also transfer about 21% less script data. | [28 measured visits](startup-2026-12-12.csv), window checks and interrupted downloads. Repeat on the release runtime under Priority 6 and older hardware under Priority 7. |
| **3. Component organization - completed on the source build** | Separated responsibilities in all 13 renderer files that exceeded 900 lines. The host now isolates table audio and map restoration. Shared features have checked owners. | 91 of 91 project checks passed. Static cycle checks cover 382 renderer modules. See the [module guide](desktop-modules.md) for the boundaries and large host files retained. |
| **4. Ruleset independence - verified for the tested mechanics on the source build** | Custom packs can define same-scale and cross-scale damage, immunity below a threshold, exceptions for one hit and rounding. | Both seats recovered 37 dot wounds and 11 ring wounds. A separate three-scale pack passed 180 combinations. See [verification and limits](development-log-2026-12-12.md#ruleset-independence-and-damage-scales). |
| **6. Installation and upgrades - native NSIS, updater UI & real campaign copy verified; elevated VM wizard trials open** | Fixed 3 real NSIS bugs caught by executing `makensis.exe` (`build/installer.nsh`: clean-install false-positive abort, NTFS junction & future-subdir bypass, ANSI/UTF-8 non-ASCII path corruption). Passed 14/14 native NSIS trials (`scripts/check-nsis-native.mjs`), full NSIS candidate compile (`release/candidate-p6`), 94/94 Electron 45.2.1 desktop suite, 6/6 packaged `.exe` UI checks, packaged `verify-updater-ui.mjs`, real NTFS junction IPC test, and disposable-copy visual/asset/rehost verification on real `Castle Zagyg Campaign` (`20/20` images, `0` errors). | [Windows acceptance checks](windows-upgrade-checks.md): only elevated per-machine NSIS wizard trials (shortcuts/registry/in-place upgrade/uninstall) remain for a disposable Windows VM or Windows Sandbox. |
| **7. Older hardware — passed on physical Intel HD Graphics 520 laptop (`1366 × 768`)** | Tested live over real LAN (`192.168.1.44:47300 → 192.168.2.40`) on a 4-core **Intel HD Graphics 520** laptop (`1366 × 768` screen, `1366 × 585` Chrome `158` viewport). Login loaded in `298 ms` warm (`250.9 KB` gzipped JS), first `2304 × 2048` map painted in `1,184 ms`, idle/pan-zoom/rain+3D-dice/Dice Picker all ran at **`54.1–56.9 FPS`** (`p50: 16.7 ms`, `p95: 16.8–16.9 ms`), 3D Dice Picker max block fell from 20+ seconds to **`174 ms`**, and JS heap held flat at **`17.22 MiB`** with `0` leaked workers and `0` errors. Caught and fixed a real small-screen `.cc-sheet` bottom overflow bug in `src/desktop.css` and verified the fix visually on the laptop. | Full hardware, FPS, memory, layout audit, and 4 laptop screenshots in [laptop-p7-2026-12-13.md](laptop-p7-2026-12-13.md) (`scripts/check-laptop-p7.mjs`). |
| **8. Three-hour simulation — passed on packaged Electron 45.2.1** | Completed a **180.7-minute, 6-seat Simulated Game Night** (`1 Electron GM + 4 Chrome players + 1 Electron player`) on packaged Electron 45.2.1 (`sandboxed: true`, hardware GPU): `1,662` cycles, `553` tiled map switches, `3,324` 3D dice rolls, `1,246 / 1,246` disconnects recovered, `2` automatic 60-min journal compactions, `0` page errors, `0` sync failures, and full Save → Rehost → Rejoin verification. Caught and fixed a tile-worker stall in `src/table/mapTiles.ts` during the first 72-minute attempt. | Full telemetry and honest watch items (slow native Tab private memory growth to ~766–857 MiB under 10× load; Chrome heap +0.12 MiB/min across 935 WS cuts) in [game-night-2026-12-13.md](game-night-2026-12-13.md). |
| **9. Re-audit — completed December 13, 2026** | Revisited all ten scorecard categories with native Electron `45.2.1`, native `makensis.exe`, controlled `memory-infra` A/B profiling, 3-hour 6-seat Game Night, and physical **Intel HD Graphics 520** laptop evidence (**9.0 / 10** overall VTT core readiness). | Full 10-category scorecard, 6 defects caught & fixed, and sole remaining sign-off item (post-reboot Windows Sandbox click-through via `scripts/run-sandbox-p6.mjs`) in [reaudit-2026-12-13.md](reaudit-2026-12-13.md). |

## How to keep this brief useful

When a priority changes, record what prompted the change. When work closes, move its result into the decisions section and link to the development log entry or test evidence. Keep the original audit as a dated comparison. Record a deferral with the reason and the condition for revisiting it.

The original vision is in `PLAN.md`. Build instructions are in `docs/development.md`. For implementation details see `docs/desktop-modules.md`, `docs/pack-games.md` and [combat rulesets](combat-rulesets.md). The [memory measurements](renderer-memory-2026-12-12.csv) accompany the December 12 log.
