# MVTT Priority 6 | Windows upgrades and campaign compatibility

**December 12, 2026 · In progress · Local checkpoint `bb110364`**

The tested saves and backups survived the change from the installed 1.3.8 campaign code to the current code. The Windows install, upgrade and rollback still need a disposable Windows system. No setup program ran on the development PC.

## What passed

| Area | Result | Scope |
|---|---|---|
| Previous release | The 489,112,901-byte setup matched the size and SHA-512 in its release manifest. Its application archive matched the installed 1.3.8 archive byte for byte. | Both the installed app and the checkout report 1.3.8. Their campaign code differs. A real update feed needs a higher candidate version. |
| Existing campaigns | 10 of 10 passed across eight rulesets and 24,567 records. | Nine sets of current save files and the latest backup of one campaign with a hosting lock. The active session was left alone. |
| Save and recovery | All 10 copies reopened after saving, restored a manual backup after a chat edit and survived ZIP export and import. All 47 historical backups opened and survived a separate save and reopen. | Compared state and records, excluding internal save generation and record file metadata. Hashes of all 122 original files read and the campaign index were unchanged. |
| Supporting files | Three synthetic campaigns written by the previous code retained maps, pictures, adventure files and game state through save, import and recovery. | Rollback used untouched pre-upgrade copies. The existing campaign test covered saved state and records. External assets for every real campaign still need a visual check. |
| Packaged application | The production build and compressed Windows payload passed integrity checks. Six checks passed under Node using the extracted application code. | Updater and folder policy, campaign files, saving, campaign assets, damage scales and pack play. No desktop UI was involved. |
| Bundled content | The old and new archives had the same 46 KPACK paths. The shelf loaded all 45 game packs and resolved all 4,227 indexed pages in the 37 books. | The other pack is a dice example. Page lookup tests loading, without judging the text or illustrations. |
| Updater | A deliberately damaged response failed checksum verification. A manual retry accepted the full setup. Hosting blocked both download and installation requests. | The packaged updater ran with a simulated 1.3.7 version and a local feed serving 1.3.8. The test stopped before installation. |
| Project suite | 81 of 81 non-desktop checks passed with the installed C&C Player's Handbook available to the spell test. | A separate run with an empty book folder excluded that required fixture and passed 80 of 81. |

The campaign sample covered AD&D 2E, Apeira Astra, Castles & Crusades, D&D 3.5E, D&D 5E, PFRPG, Traveller and Worldbuilding.

## Folder protection

The previous Settings code accepted the application directory as a content location. Setup replaces that tree during an update. The old installer customization also tried to delete an older installation recursively after calling its uninstaller, even if that call failed.

- Settings now rejects the program directory and its descendants before writing the preference. The test includes a simulated junction and a similarly named sibling.
- Setup checks the previous and selected content paths. It uses the saved preference first, then Documents under Maelstrom VTT, then the older Kraken VTT folder when that is the only one present.
- Registered updates use the standard electron-builder upgrade path. Removing an unregistered legacy installation is opt-in. The custom step runs before installing new files and stops on a failed uninstaller. The extra recursive deletion was removed.
- The installer checks are based on source inspection against the project's electron-builder templates. Native behavior remains unverified. Do not assume that a changed preference moved existing assets.

## Native Electron 45.2.1 and NSIS verification (December 12, 2026)

Ran outside the restricted Codex runner on the development PC using the pinned **Electron 45.2.1** runtime with its normal sandbox (`sandboxed: true`, no `--no-sandbox`) and hardware GPU acceleration (`compositing`, `webgl`, and `raster` enabled). No live campaigns, user settings, Windows permissions or installed application files were modified.

| Area | Result | Scope |
|---|---|---|
| Full desktop project suite | **94 / 94 passed** (`3m 59s`) | `npm run check:project -- --desktop` on real Electron 45.2.1 with normal sandbox and GPU (including `startup-ui`, `studio-tools`, `book-desktop`, `desktop-layout`, `character`, `wizard`, `wizard-pages`, `saving-ui`, `item-rejoin-ui`, `damage-scales-ui`, `dice-memory`, and `memory-ui`). |
| NSIS compilation (`makensis.exe`) | **Compiled cleanly** (`44s`) | Built candidate `release/candidate-p6/Maelstrom-VTT-Setup.exe` (`489,924,564` bytes, SHA-512 `gy66REsF7GjUi6UwN2Z3j/5PiT4/6PUYLTJ6Mt+isAewSv62JPoTEupSSu0HSRrfwrF48ammLyo7LQwAPPKTBQ==`) plus uninstaller and `.blockmap` from `build/installer.nsh` with zero NSIS errors. Existing released `1.3.8` artifacts in `release/` stayed untouched. |
| Packaged clean-install & pack hot-drop | **Passed** (caught & fixed a bug in `electron/books.cjs`) | Running `verify-clean-install.mjs` against `release/candidate-p6/win-unpacked/Maelstrom VTT.exe` caught a 2-second folder-stat throttle in `electron/books.cjs` that could hide a newly dropped `.kpack` right after leaving a campaign. Fixing `books.list()` / `books.files()` / `releaseBooks()` to re-stat folder mtimes immediately made both source and packaged runs pass across all 8 built-in game packs + dropped pack + 20-wall map. |
| Packaged Electron 45.2.1 play, save, startup & memory | **6 / 6 passed** (`KRAKEN_APP=.../Maelstrom VTT.exe`) | Passed `verify-clean-install.mjs`, `check-damage-scales-ui.mjs` (GM + Chrome 158 cross-scale hits, disk check, rehost & live band switch), `check-saving-ui.mjs`, `check-item-rejoin-ui.mjs`, `check-startup-ui.mjs` (launcher `599 ms`, login `244 ms` / `250,806` compressed bytes, player map `1,988 ms`), and `check-memory-ui.mjs` (`0` blobs / `0` workers on exit across 5 rehosts). |
| Packaged IPC folder safeguards + real NTFS junction | **Passed** (`sandboxed: true`) | Called `window.kraken.pickContentRoot()` on the packaged Electron 45.2.1 `.exe`: accepted a safe non-ASCII sibling (`Maelstrom VTT Content Café`) and rejected the install folder, `resources` subdir, uppercase path, trailing separator, and a **real Windows NTFS junction** pointing into `win-unpacked\resources`. |
| 6-seat Simulated Game Night smoke test (`scripts/check-game-night.mjs`) | **Passed** (`2.8 min`, `20` cycles, `15/15` reconnects, `0` errors) | Ran 1 packaged Electron 45.2.1 GM + 4 isolated Chrome 158 browser players + 1 independent packaged Electron 45.2.1 player on a Castles & Crusades campaign across 3 tiled 2304×2048 maps with walls/doors/lights, combat, 3D dice rolls, inventory edits, deliberate Chrome WS cuts + Electron offline/online drops, quiet cooldown, CSV/JSONL telemetry, and Save -> Leave -> Disk -> Rehost -> Rejoin state verification. Blobs & workers stayed flat (`10` GM blobs, `24` EP blobs, `144` total Chrome blobs, `0` workers). Ready for the full 3-hour (`--minutes=180`) run. |

## Remaining Windows acceptance checks (disposable Windows snapshot)

Use disposable Windows snapshots (Windows Sandbox or a clean VM), a separate copy of the last released setup and the candidate built from the reviewed source (`release/candidate-p6/Maelstrom-VTT-Setup.exe`). Keep Electron 45.2.1 and the normal sandbox.

| Trial | Acceptance criteria |
|---|---|
| 1. Clean NSIS install & uninstall | Run `Maelstrom-VTT-Setup.exe` on a clean Windows snapshot (NSIS compilation & packaged clean-profile launch already verified above). Confirm one desktop shortcut, one Start Menu entry, one uninstall entry, correct installation path, and custom paths with spaces / non-ASCII text. |
| 2. Upgrade a populated installation | Install the previous release (`1.3.8`). Create a disposable campaign, add a map, token and custom pack, save and close. Snapshot the profile and external content. Upgrade through setup and repeat from the snapshot through the updater with a higher version (`1.3.9`). |
| 3. Installer-time path protection | Exercise `CheckContentLocation` inside the running NSIS setup/uninstaller wizard (in-app Settings + real NTFS junction protection already verified on packaged Electron 45.2.1 above). |
| 4. Legacy Kraken VTT cleanup | Verify the unchecked option leaves an unregistered legacy installation alone; test successful cleanup and a failing legacy uninstaller aborting before file removal. |
| 5. Play and save on installed build | Core packaged Electron 45.2.1 play, cross-scale damage, saving, reconnects, startup & memory verified above; repeat quick smoke after real NSIS upgrade. |
| 6. Recover and roll back | Restore the previous backup on a copy, uninstall with default keep-data choice, and verify pre-upgrade snapshot opens cleanly in the previous release. |

## Repeatable checks

Run `node scripts/check-upgrade.mjs` for folder and updater policy using a disposable profile and simulated updater events. Run `npm run check:project -- --desktop` for the full 94-check Electron 45.2.1 suite. Point `KRAKEN_APP` at `release/candidate-p6/win-unpacked/Maelstrom VTT.exe` to run `node scripts/verify-clean-install.mjs`, `node scripts/check-damage-scales-ui.mjs`, or `node scripts/check-game-night.mjs --minutes=180 --out=docs/game-night-2026-12-12`.
