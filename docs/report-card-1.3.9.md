# Maelstrom VTT 1.3.9 · Project report card

**December 13, 2026 · Windows release candidate · 90.4 / 100 (A−) · Exact `1.3.9` hash verified**

**Verdict.** **Release-ready** (exact frozen `1.3.9` installer SHA-256 `535e4f56a9254bdccb97eb0c2c40d4fa781ac2897127a6c33ff9a94108051ea8` passed all **7 / 7 packaged Electron `45.2.1` UI checks** and all **5 interactive Windows Sandbox wizard + real `1.3.8 → 1.3.9` loopback updater feed trials**). Code signing remains optional for unsigned community builds.

The score is my engineering judgment. Each area contributes ten points. A score of 9 means strong evidence in the tested environment with a defined gap. An 8 means the feature works but has a material maintenance or coverage limitation. A 10 requires both repeatable tests and representative field evidence. The earlier [audit](reaudit-2026-12-13.md) reported 9.0/10. The new result also rounds to 9.0/10. The additional tests improve confidence more than the headline score.

## Ten areas

| Area | Score | Evidence and remaining gap |
|---|---:|---|
| Technology | 9.0 | TypeScript and Vite built successfully. Electron 45.2.1 produced an x64 installer. No Windows publisher signature. |
| Architecture | 8.8 | The dependency check examined 382 desktop modules. Permission and host consistency checks passed. The table server and map state still concentrate substantial responsibilities. |
| Visual presentation | 9.0 | Prior packaged UI and laptop checks covered sheet scrolling at 1366 × 768. Windows scaling at 125% and 150% still needs visual review. |
| Browser access | 9.2 | In the five-seat test, 100 updates sent 38,916 bytes versus 3,254,551 for full maps, a 98.8% reduction in that scenario. Safari, Firefox and real WAN conditions have less evidence. |
| Feature breadth | 9.0 | Campaign management, combat, maps, sound, books and custom games passed checks. All 45 bundled game packs passed list checks. Those checks do not measure every adventure's completeness. |
| Older hardware | 8.8 | Prior Intel HD 520 measurements reached 54–57 FPS on the tested scenes. Software rendering and prolonged battery use remain unmeasured. |
| Maintainability | 8.7 | The largest renderer TypeScript file measured 898 lines. The table server and map state are roughly 4,700 and 3,100 lines. The tabletop bundle is 1.37 MB before compression. |
| Ruleset independence | 9.0 | Ten universal ruleset groups passed. Manifest checks covered 12 manifests, 15 campaign rulesets and 82 components. New custom packs still need individual play tests. |
| Testing | 9.5 | 81 project checks and 14 native NSIS trials passed on the candidate. Earlier six-seat testing exercised failure recovery. See the Windows evidence below for coverage limits. |
| Data reliability | 9.4 | Forced termination, journal replay, torn writes, retention and restore passed. Previous elevated tests protected data during unsafe upgrades. Physical power loss and binary rollback remain untested here. |

## Candidate evidence

[Detailed check results](checks-1.3.9.json) cover the project, native installer macros and pack lists. The frozen installer and matching metadata are under `release/verified-139`. A later rebuild produced the same app.asar hash with different installer bytes.

| Check | Result |
|---|---|
| Core regression | 81/81 passed. Includes 135 table messages, 52 tracker actions, 86 Map Studio controls and 134 agent tools in the coverage check. |
| Native installer | 14/14 passed. Includes existing and future folders below junctions, Unicode paths, and aborting before writes when the legacy uninstaller fails. |
| Package | All 6,373 file hashes matched the app archive's integrity metadata. The 45 game packs and one dice example account for the 46 packaged .kpack files. |
| Update metadata | Installer version 1.3.9, 489,932,547 bytes. SHA-512 and size matched latest.yml. The block map's 23,400 block sizes sum to the installer size. These checks establish internal consistency, not publisher identity. |
| Packaged UI (`release/candidate-139/win-unpacked/Maelstrom VTT.exe`) | **7 / 7 passed** (`1m 37s`, exact matching `app.asar` SHA-256 `227e209c...`) on pinned Electron `45.2.1` (`sandboxed: true`, hardware GPU) + Chrome `158`: `verify-clean-install`, `verify-updater-ui`, `check-damage-scales-ui`, `check-saving-ui`, `check-item-rejoin-ui`, `check-startup-ui`, and `check-memory-ui`. |
| Interactive Windows Sandbox (`release/verified-139`, SHA-256 `535e4f56...`) | **5 / 5 interactive trials passed** on Windows 11 Sandbox (`26100`): (1) custom non-ASCII path `C:\Test Café\Maelstrom VTT` + `C:\Data Café` + unchecked legacy Kraken VTT preserved, (2) interactive keep-data uninstall (`0/0/0` desktop/start/reg, markers preserved), (3) checked legacy uninstaller ran before file writes + default install (`1/1/1`), (4) interactive wizard upgrade `1.3.8 → 1.3.9` rehosting campaign (`1/1/1`), and (5) real offline loopback updater feed (`/latest.yml` + `/Maelstrom-VTT-Setup.exe`) downloading, verifying SHA-512, installing `1.3.9`, preserving `C:\Data Café`, and rehosting campaign. Logs: [run 1](sandbox-139-wizard-run1.log), [run 2](sandbox-139-wizard-run2.log), [feed](sandbox-139-feed.log). |

Installer SHA-256
`535e4f56a9254bdccb97eb0c2c40d4fa781ac2897127a6c33ff9a94108051ea8`

## Windows acceptance

The [five silent Sandbox trials](sandbox-p6-2026-12-13.json) ran on the preceding candidate. They included two launches, keep-data uninstall, a custom path, in-place upgrade and three unsafe operations. Each unsafe operation returned 2, and the marker survived. These tests used a different installer hash.

## Earlier evidence retained

- [Six-seat simulated game night](game-night-2026-12-13.md) ran for 180.73 minutes. All 1,246 intentional reconnects recovered, with zero page or sync errors. The session verified saving, leaving, reopening and rejoining.
- [Physical laptop test](laptop-p7-2026-12-13.md) used Chrome on an Intel HD 520 over LAN. Its frame rate is specific to the measured scenes and hardware.
- [Prior desktop audit](reaudit-2026-12-13.md) recorded 94/94 desktop-inclusive checks and six packaged UI checks. The 81 current checks overlap that suite. The counts should not be added together.

## Next priorities

1. Record the wizard and feed results against this exact installer hash. Verify rollback on a disposable copy before relying on it for recovery.
2. Test both 125% and 150% display scaling, then repeat a remote session in Firefox and Safari.
3. Profile the tabletop bundle and isolate map and session responsibilities behind the existing behavioral tests. Preserve visual effects and play features.

PDF conversion remains outside the VTT rating. No public release was created.
