# MVTT Priority 6 | Windows upgrades and campaign compatibility

**December 12–13, 2026 · 5/5 automated Sandbox trials passed · Local checkpoint `b1e9480e`**

The tested saves and backups survived the change from the installed 1.3.8 campaign code to the current code. The silent install and upgrade passed in Windows Sandbox. This run did not test rollback. No setup program ran on the development PC.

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

## Native Electron 45.2.1 and NSIS verification (December 12–13, 2026)

Ran outside the restricted Codex runner on the development PC using the pinned **Electron 45.2.1** runtime with its normal sandbox (`sandboxed: true`, no `--no-sandbox`) and hardware GPU acceleration (`compositing`, `webgl`, and `raster` enabled), plus real **`makensis.exe` (`nsis-3.0.4.1`)** native Windows execution. No live campaigns, user settings, Windows permissions or installed application files were modified.

| Area | Result | Scope |
|---|---|---|
| Full desktop project suite | **94 / 94 passed** (`3m 59s`) | `npm run check:project -- --desktop` on real Electron 45.2.1 with normal sandbox and GPU (including `startup-ui`, `studio-tools`, `book-desktop`, `desktop-layout`, `character`, `wizard`, `wizard-pages`, `saving-ui`, `item-rejoin-ui`, `damage-scales-ui`, `dice-memory`, and `memory-ui`). |
| Native NSIS macro execution (`scripts/check-nsis-native.mjs`) | **14 / 14 passed** (caught & fixed **3 real bugs** in `build/installer.nsh`!) | Executing real `makensis.exe` binaries against `build/installer.nsh` exposed: (1) NSIS's built-in `GetFullPathName` returns `""` on non-existent dirs, making `CheckContentLocation` compare `"\" == "\"` and **abort every brand-new clean Windows install**; (2) future subfolders inside `$INSTDIR` and real Windows NTFS junctions bypassed protection; (3) NSIS `FileRead`/`FileWrite` used ANSI instead of UTF-8, corrupting non-ASCII paths (`Café`). Fixed all three via Win32 `kernel32::GetFullPathNameW`, `CreateFileW`/`GetFinalPathNameByHandleW` (walking up ancestors), and `CP_UTF8` `ReadUtf8FirstLine`/`WriteUtf8File`. Verified all 4 allow cases (including clean install & sibling), all 8 block cases (including future subdir, mixed case, trailing slashes, `..`, real NTFS junction, and future subdir under junction), UTF-8 + BOM round-trip, and failing legacy uninstaller abort before file writes. |
| Full NSIS installer compilation (`makensis.exe`) | **Compiled cleanly** (`1m 05s`) | Rebuilt candidate `release/candidate-p6/Maelstrom-VTT-Setup.exe` (`489,932,654` bytes, SHA-512 `waK3+Q2h7o8JfwjEK4TGNRUk2t3H7ysPwkjO0H27WGl6wgYOIGp7/Q+9/q7mQ6GDgoGJHERMk1xB8ts3n4QgzQ==`) + uninstaller + `.blockmap` from the fixed `build/installer.nsh` and `src/table/mapTiles.ts` with zero errors. Existing released `1.3.8` artifacts in `release/` stayed untouched. |
| Packaged auto-updater UI (`scripts/verify-updater-ui.mjs`) | **Passed** (`KRAKEN_APP=.../Maelstrom VTT.exe`) | Loopback feed serving `99.0.0` (`3,145,728` bytes): start screen displayed update + What's New, hosting hid the notice & refused downloads (`1` feed check total), returning to start screen downloaded, verified SHA-512, and offered `Restart and install` (stopped before install). |
| Real campaign visual & asset upgrade trial (disposable copy) | **Passed** (`0` broken images, `0` page errors) | Copied real `Castle Zagyg Campaign` (`Castles & Crusades`, `52707ca57f64c2d5`) into a temp profile and opened in packaged Electron `45.2.1`: loaded `59` books (`7` active), `7` combat entries, `The Outs Inn` (`97` walls, `1` token, Dry Parchment theme, portrait/chat/regions), `20 / 20` images loaded cleanly, passed `Save → Leave → Rehost` with identical scene & token count, and verified original `%APPDATA%\kraken-vtt\campaigns.json` SHA-256 (`210cc5213815b041...`) stayed byte-identical. |
| Packaged clean-install & pack hot-drop | **Passed** (caught & fixed a bug in `electron/books.cjs`) | Running `verify-clean-install.mjs` against `release/candidate-p6/win-unpacked/Maelstrom VTT.exe` caught a 2-second folder-stat throttle in `electron/books.cjs` that could hide a newly dropped `.kpack` right after leaving a campaign. Fixing `books.list()` / `books.files()` / `releaseBooks()` to re-stat folder mtimes immediately made both source and packaged runs pass across all 8 built-in game packs + dropped pack + 20-wall map. |
| Packaged Electron 45.2.1 play, save, startup & memory | **6 / 6 passed** (`KRAKEN_APP=.../Maelstrom VTT.exe`) | Passed `verify-clean-install.mjs`, `check-damage-scales-ui.mjs` (GM + Chrome 158 cross-scale hits, disk check, rehost & live band switch), `check-saving-ui.mjs`, `check-item-rejoin-ui.mjs`, `check-startup-ui.mjs` (launcher `599 ms`, login `244 ms` / `250,806` compressed bytes, player map `1,988 ms`), and `check-memory-ui.mjs` (`0` blobs / `0` workers on exit across 5 rehosts). |
| Packaged IPC folder safeguards + real NTFS junction | **Passed** (`sandboxed: true`) | Called `window.kraken.pickContentRoot()` on the packaged Electron 45.2.1 `.exe`: accepted a safe non-ASCII sibling (`Maelstrom VTT Content Café`) and rejected the install folder, `resources` subdir, uppercase path, trailing separator, and a **real Windows NTFS junction** pointing into `win-unpacked\resources`. |
| 3-hour 6-seat Simulated Game Night (`scripts/check-game-night.mjs`) | **Passed** (`180.73 min`, `1,662` cycles, `1,246 / 1,246` reconnects, `0` errors) | Full report in [game-night-2026-12-13.md](game-night-2026-12-13.md). Caught & fixed a tile-worker stall in `src/table/mapTiles.ts` at minute 72 of the first run, then completed the full 3-hour marathon on packaged Electron `45.2.1` (`sandboxed: true`, hardware GPU) with `553` tiled map transitions, `3,324` 3D dice rolls, `2` automatic 60-minute journal compactions, and verified Save → Leave → Disk → Rehost → Rejoin persistence. |

## Windows Sandbox results (December 13, 2026)

[All five automated trials passed](sandbox-p6-2026-12-13.json) from 20:40:15 to 20:43:50 Pacific on Windows build 26100. The guest ran elevated with networking disabled. The candidate setup SHA-256 was `3E03D38E19BBCB980A22E30454B2A180EF245C10D01B729D9766663182A714D2`.

| Trial | Observed result |
|---|---|
| 1A | Clean install matched the candidate app.asar hash. One desktop shortcut, one Start Menu shortcut and one uninstall entry. Both launches stayed running for the observation period. |
| 1B | Explicit keep-data uninstall removed the app, shortcuts and registration. Profile and Documents markers survived. |
| 1C | Install, launch and uninstall passed under a path containing spaces and Café. |
| 2 | Upgrading released 1.3.8 replaced app.asar with the candidate, retained single registrations and preserved the UTF-8 content path, campaign marker and pack marker. The upgraded app launched. |
| 3 | Direct subfolder upgrade, junction upgrade and junction uninstall each returned 2. The protected marker survived all three. Safe uninstall succeeded after restoring the content path. |

For another run, use `node scripts/run-sandbox-p6.mjs --prepare-only` and open the freshly printed .wsb file from the Windows desktop. The restricted launcher returned 0x8007041D. Direct launch succeeded. Check the adjacent out folder for DONE and sandbox-result.json.

## Interactive Windows Sandbox results on frozen `1.3.9` (`535e4f56...`, December 13, 2026)

All **7 / 7 packaged Electron `45.2.1` UI checks** (`verify-clean-install`, `verify-updater-ui`, `check-damage-scales-ui`, `check-saving-ui`, `check-item-rejoin-ui`, `check-startup-ui`, `check-memory-ui`) and all **5 interactive NSIS wizard + real `1.3.8 → 1.3.9` loopback updater feed trials** passed against the exact frozen `release/verified-139/Maelstrom-VTT-Setup.exe` (`535e4f56a9254bdccb97eb0c2c40d4fa781ac2897127a6c33ff9a94108051ea8`, matching `app.asar` SHA-256 `227e209c...`):

| Trial | Observed result |
|---|---|
| 1. Custom wizard & unchecked legacy | **PASS** — Installed to `C:\Test Café\Maelstrom VTT` with `C:\Data Café`, all 4 Art & Sound optional packs unchecked, unchecked legacy `C:\Program Files\Kraken VTT` untouched, `1/1/1` shortcuts/reg. |
| 2. Interactive keep-data uninstall | **PASS** — Clicked "No" on data removal prompt, `0/0/0` shortcuts/reg, both `%APPDATA%\kraken-vtt` and `C:\Data Café` markers survived. |
| 3. Checked legacy & default install | **PASS** — Legacy `Uninstall Kraken VTT.exe` executed *before* new files were written with `/S /KEEP_APP_DATA --updated _?=C:\Program Files\Kraken VTT`, `1/1/1` shortcuts/reg. |
| 4. Interactive wizard upgrade (`1.3.8 → 1.3.9`) | **PASS** — Created `Wizard upgrade` campaign in installed `1.3.8`, upgraded via `1.3.9` wizard, `1/1/1` shortcuts/reg, relaunched `1.3.9`, rehosted campaign cleanly. |
| 5. Real loopback feed auto-update (`1.3.8 → 1.3.9`) | **PASS** — `1.3.8` discovered `1.3.9` from loopback `/latest.yml`, downloaded `/Maelstrom-VTT-Setup.exe` via real auto-updater, verified SHA-512, installed `1.3.9`, relaunched `1.3.9`, verified `1/1/1` + `app.asar` hash + `C:\Data Café` preserved, and rehosted `Feed upgrade` campaign. |

Logs archived in [sandbox-139-wizard-run1.log](sandbox-139-wizard-run1.log), [sandbox-139-wizard-run2.log](sandbox-139-wizard-run2.log), and [sandbox-139-feed.log](sandbox-139-feed.log). Also caught & fixed a test-harness root-dir `EPERM` (`C:\test-agent.json` → `C:\mvtt-test\agent.json`) and NSIS `WM_COMMAND` advance in `scripts/sandbox-139.ps1`.

*(Original interactive acceptance checklist retained below for reference.)*

| Trial | Acceptance criteria |
|---|---|
| 1. Clean elevated NSIS install & uninstall | Run `Maelstrom-VTT-Setup.exe` on a clean Windows VM. Confirm 1 desktop shortcut, 1 Start Menu entry, 1 Add/Remove Programs entry, custom install path with spaces/non-ASCII, and default keep-data uninstall leaving profile & content intact. |
| 2. In-place upgrade from `1.3.8` | Install released `1.3.8`, create a disposable campaign, snapshot VM, then upgrade via setup wizard and via live updater feed (`1.3.9`). Confirm shortcuts, registry, selected content folder, and campaign continuity. |
| 3. Live legacy Kraken VTT uninstaller UI | Confirm unchecked legacy box leaves an unregistered `Program Files\Kraken VTT` untouched, and checked box runs its uninstaller cleanly before new files are written. |

## Repeatable checks

Run `node scripts/check-nsis-native.mjs` for all 14 native Windows NSIS macro & NTFS junction trials, `node scripts/check-upgrade.mjs` for Node folder/updater policy, and `npm run check:project -- --desktop` for the 94-check Electron 45.2.1 suite. Point `KRAKEN_APP` at `release/candidate-p6/win-unpacked/Maelstrom VTT.exe` to run `node scripts/verify-clean-install.mjs`, `node scripts/verify-updater-ui.mjs`, `node scripts/check-damage-scales-ui.mjs`, or `node scripts/check-game-night.mjs --minutes=180 --out=docs/game-night-2026-12-13`.
