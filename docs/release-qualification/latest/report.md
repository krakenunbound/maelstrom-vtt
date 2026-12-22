# Maelstrom VTT 1.4.5 — Release Qualification Report

- **Verdict:** **BLOCKED (FAIL)** (114/115 checks passed in 376.4s)
- **Mode:** `desktop` · **Generated:** 2026-12-17T03:47:13.778Z
- **Revision:** `ef0bc9c6` on `main` (working tree dirty)
- **Runtime:** Electron 45.2.1 · Node v25.2.1 · win32 10.0.26300 (x64)
- **Hardware:** Intel(R) Core(TM) i7-14700K (28 cores, 63.8 GB RAM)
- **Bundle:** 60 JS chunks, 4093.1 KB raw (1378.9 KB gzip), 637.2 KB CSS; largest chunk `tabletop-ojBIe_0U.js` (175.5 KB gzip)

## Release Qualification Matrix (10 Pillars)

| Category | Status | Passed | Duration | Coverage |
| --- | :---: | :---: | ---: | --- |
| **Functional Regression** | **PASS** | 39/39 | 94.9s | Core tabletop gameplay, combat, dice, spells, books, audio, map play, and competitive feature parity. |
| **Performance Regression** | **PASS** | 3/3 | 38.2s | 12+ player scalability, 16K maps, render budgets, startup speed, and bundle size discipline. |
| **Memory Consumption** | **PASS** | 6/6 | 10.8s | Sustained memory bounds for media, maps, undo history, tables, 3D dice, and live Electron sessions. |
| **Visual Regression** | **FAIL** | 9/10 | 79.4s | Multi-resolution layout, scaling, themes, desktop ergonomics, books, studio, and interactive UI polish. |
| **Multiplayer Synchronization** | **PASS** | 10/10 | 32.7s | Session security, map wire/stream sync, reconnect storms, Cloud Relay recovery, slow Wi-Fi, and mobile. |
| **Campaign Compatibility** | **PASS** | 17/17 | 72.4s | Campaign files, hooks, assets, character sheets, wizards, saving schedules, and cross-session state. |
| **Ruleset Compatibility** | **PASS** | 27/27 | 65.3s | All built-in rulesets, external pack-games, universal ruleset isolation, and combat/damage scales. |
| **Installation & Upgrades** | **FAIL** | 5/6 | 41.6s | Production build, desktop module architecture, folder safety, updater policy, and content packaging. |
| **Data Recovery** | **PASS** | 9/9 | 8.6s | Atomic saves, journal replay, SHA-256 backup verification, corrupt-backup refusal, ENOSPC, and Health Check. |
| **Agent Tool Coverage** | **PASS** | 6/6 | 1.8s | 100% parity between table/tracker/Map Studio UI actions and MCP agent tools plus release QA self-checks. |

## Baseline Comparison

- **BLOCKER:** 1 check(s) failed in this release candidate.
- Total JS gzipped delta vs baseline: +0.1% (1378.9 KB vs 1377.6 KB).
- Total suite duration vs baseline: +4.6% (376.4s vs 359.9s).

## Failed Checks

- **startup-ui** (21.2s): startup-ui.log

## Slowest Checks (Top 10)

| Check | Status | Duration |
| --- | :---: | ---: |
| `damage-scales-ui` | PASS | 49.2s |
| `wizard` | PASS | 35.0s |
| `startup-ui` | FAIL | 21.2s |
| `turn-timer` | PASS | 17.8s |
| `sound` | PASS | 17.3s |
| `build` | PASS | 15.4s |
| `performance-ui` | PASS | 15.2s |
| `item-rejoin-ui` | PASS | 13.6s |
| `studio-tools` | PASS | 12.3s |
| `book-desktop` | PASS | 12.0s |

## Complete Check Ledger

| # | Check | Primary Pillar | Status | Duration |
| ---: | --- | --- | :---: | ---: |
| 1 | `build` | Installation & Upgrades | PASS | 15.4s |
| 2 | `adnd2e` | Ruleset Compatibility | PASS | 0.3s |
| 3 | `astra` | Ruleset Compatibility | PASS | 0.1s |
| 4 | `attack` | Functional Regression | PASS | 0.3s |
| 5 | `bfrpg-spells` | Ruleset Compatibility | PASS | 0.5s |
| 6 | `bfrpg` | Ruleset Compatibility | PASS | 0.5s |
| 7 | `bookkeeping` | Functional Regression | PASS | 1.9s |
| 8 | `cairn` | Ruleset Compatibility | PASS | 0.6s |
| 9 | `campaign-files` | Campaign Compatibility | PASS | 1.9s |
| 10 | `upgrade` | Installation & Upgrades | PASS | 0.1s |
| 11 | `cards` | Functional Regression | PASS | 0.9s |
| 12 | `cast-text` | Functional Regression | PASS | 0.3s |
| 13 | `chat` | Functional Regression | PASS | 4.8s |
| 14 | `combat-delay` | Functional Regression | PASS | 0.2s |
| 15 | `combat-display` | Functional Regression | PASS | 0.2s |
| 16 | `combat-fixes` | Functional Regression | PASS | 0.4s |
| 17 | `combat` | Functional Regression | PASS | 0.3s |
| 18 | `coverage` | Agent Tool Coverage | PASS | 0.1s |
| 19 | `desktop-modules` | Installation & Upgrades | PASS | 0.6s |
| 20 | `host-architecture` | Installation & Upgrades | PASS | 3.4s |
| 21 | `dnd35` | Ruleset Compatibility | PASS | 0.2s |
| 22 | `dnd5e-apply` | Ruleset Compatibility | PASS | 0.4s |
| 23 | `dnd5e` | Ruleset Compatibility | PASS | 0.3s |
| 24 | `effects` | Functional Regression | PASS | 1.2s |
| 25 | `fate` | Ruleset Compatibility | PASS | 0.3s |
| 26 | `forged` | Ruleset Compatibility | PASS | 0.3s |
| 27 | `game-options` | Functional Regression | PASS | 1.0s |
| 28 | `hidden-combat` | Functional Regression | PASS | 0.2s |
| 29 | `ironsworn` | Ruleset Compatibility | PASS | 0.6s |
| 30 | `item-rejoin` | Multiplayer Synchronization | PASS | 0.1s |
| 31 | `krits` | Functional Regression | PASS | 0.2s |
| 32 | `manifests` | Ruleset Compatibility | PASS | 0.4s |
| 33 | `map-play` | Functional Regression | PASS | 2.1s |
| 34 | `mgt2` | Ruleset Compatibility | PASS | 0.2s |
| 35 | `modifiers` | Functional Regression | PASS | 5.0s |
| 36 | `offscene-effects` | Functional Regression | PASS | 1.2s |
| 37 | `pack-game` | Ruleset Compatibility | PASS | 0.7s |
| 38 | `party` | Functional Regression | PASS | 0.6s |
| 39 | `play-updates` | Functional Regression | PASS | 0.1s |
| 40 | `ready-check` | Multiplayer Synchronization | PASS | 2.5s |
| 41 | `saving` | Campaign Compatibility | PASS | 0.7s |
| 42 | `session` | Multiplayer Synchronization | PASS | 0.8s |
| 43 | `session-requests` | Multiplayer Synchronization | PASS | 0.1s |
| 44 | `spell-parse` | Functional Regression | PASS | 0.1s |
| 45 | `spell-uses` | Functional Regression | PASS | 0.0s |
| 46 | `spells` | Functional Regression | PASS | 1.2s |
| 47 | `srd5e` | Ruleset Compatibility | PASS | 0.6s |
| 48 | `starships` | Functional Regression | PASS | 0.2s |
| 49 | `targeting` | Functional Regression | PASS | 0.3s |
| 50 | `templates` | Functional Regression | PASS | 0.4s |
| 51 | `turn-timer` | Functional Regression | PASS | 17.8s |
| 52 | `universal-ruleset` | Ruleset Compatibility | PASS | 0.8s |
| 53 | `ruleset-independence` | Ruleset Compatibility | PASS | 0.9s |
| 54 | `combat-rulesets` | Ruleset Compatibility | PASS | 0.1s |
| 55 | `damage-scales` | Ruleset Compatibility | PASS | 0.5s |
| 56 | `map` | Functional Regression | PASS | 0.7s |
| 57 | `campaign-hooks` | Campaign Compatibility | PASS | 0.2s |
| 58 | `map-stream` | Multiplayer Synchronization | PASS | 0.1s |
| 59 | `map-wire` | Multiplayer Synchronization | PASS | 0.7s |
| 60 | `worldbuilding` | Ruleset Compatibility | PASS | 0.5s |
| 61 | `dice` | Functional Regression | PASS | 4.3s |
| 62 | `first-run` | Functional Regression | PASS | 0.1s |
| 63 | `campaign-assets` | Campaign Compatibility | PASS | 0.6s |
| 64 | `studio-save` | Campaign Compatibility | PASS | 0.2s |
| 65 | `dice-chat-fg` | Functional Regression | PASS | 4.7s |
| 66 | `session-tools` | Multiplayer Synchronization | PASS | 2.5s |
| 67 | `pack-play` | Ruleset Compatibility | PASS | 0.3s |
| 68 | `books` | Functional Regression | PASS | 3.6s |
| 69 | `book-search` | Functional Regression | PASS | 0.5s |
| 70 | `character-owner` | Functional Regression | PASS | 0.5s |
| 71 | `sound` | Functional Regression | PASS | 17.3s |
| 72 | `table-audio` | Functional Regression | PASS | 0.0s |
| 73 | `pack-gates` | Ruleset Compatibility | PASS | 0.7s |
| 74 | `studio-grid` | Agent Tool Coverage | PASS | 0.3s |
| 75 | `studio-server` | Agent Tool Coverage | PASS | 1.1s |
| 76 | `content` | Installation & Upgrades | PASS | 1.0s |
| 77 | `studio-web` | Agent Tool Coverage | PASS | 0.0s |
| 78 | `5e-sheet` | Campaign Compatibility | PASS | 7.9s |
| 79 | `5e-sheet-details` | Campaign Compatibility | PASS | 4.7s |
| 80 | `performance-scale` | Performance Regression | PASS | 7.6s |
| 81 | `feature-parity` | Functional Regression | PASS | 0.8s |
| 82 | `resilience` | Multiplayer Synchronization | PASS | 4.5s |
| 83 | `disaster-recovery` | Data Recovery | PASS | 0.4s |
| 84 | `release-qualification` | Agent Tool Coverage | PASS | 0.1s |
| 85 | `migration-converters` | Campaign Compatibility | PASS | 0.1s |
| 86 | `campaign-migration` | Campaign Compatibility | PASS | 0.2s |
| 87 | `migration-tools` | Agent Tool Coverage | PASS | 0.2s |
| 88 | `migration-torture` | Campaign Compatibility | PASS | 0.2s |
| 89 | `stage5b` | Campaign Compatibility | PASS | 0.8s |
| 90 | `dice-rails` | Functional Regression | PASS | 0.8s |
| 91 | `media-memory` | Memory Consumption | PASS | 0.2s |
| 92 | `map-memory` | Memory Consumption | PASS | 0.2s |
| 93 | `undo-memory` | Memory Consumption | PASS | 0.5s |
| 94 | `table-memory` | Memory Consumption | PASS | 0.6s |
| 95 | `startup-ui` | Visual Regression | FAIL | 21.2s |
| 96 | `studio-tools` | Visual Regression | PASS | 12.3s |
| 97 | `studio-editor-polish-ui` | Visual Regression | PASS | 8.2s |
| 98 | `migrate-ui` | Visual Regression | PASS | 2.9s |
| 99 | `book-desktop` | Visual Regression | PASS | 12.0s |
| 100 | `desktop-layout` | Visual Regression | PASS | 2.5s |
| 101 | `visual-polish-ui` | Visual Regression | PASS | 6.4s |
| 102 | `window-book-ux-ui` | Visual Regression | PASS | 8.4s |
| 103 | `performance-ui` | Performance Regression | PASS | 15.2s |
| 104 | `feature-parity-ui` | Visual Regression | PASS | 3.7s |
| 105 | `resilience-ui` | Multiplayer Synchronization | PASS | 8.0s |
| 106 | `disaster-recovery-ui` | Data Recovery | PASS | 1.7s |
| 107 | `character` | Campaign Compatibility | PASS | 8.1s |
| 108 | `wizard` | Campaign Compatibility | PASS | 35.0s |
| 109 | `wizard-pages` | Campaign Compatibility | PASS | 6.1s |
| 110 | `saving-ui` | Campaign Compatibility | PASS | 2.5s |
| 111 | `item-rejoin-ui` | Multiplayer Synchronization | PASS | 13.6s |
| 112 | `damage-scales-ui` | Ruleset Compatibility | PASS | 49.2s |
| 113 | `ruleset-independence-ui` | Ruleset Compatibility | PASS | 4.9s |
| 114 | `dice-memory` | Memory Consumption | PASS | 2.4s |
| 115 | `memory-ui` | Memory Consumption | PASS | 7.0s |
