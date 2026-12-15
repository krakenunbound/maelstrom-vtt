# Maelstrom VTT 1.4.0 — Release Qualification Report

- **Verdict:** **QUALIFIED (PASS)** (108/108 checks passed in 340.0s)
- **Mode:** `desktop` · **Generated:** 2026-12-15T00:05:29.772Z
- **Revision:** `79aea066` on `main` (working tree dirty)
- **Runtime:** Electron 45.2.1 · Node v25.2.1 · win32 10.0.26300 (x64)
- **Hardware:** Intel(R) Core(TM) i7-14700K (28 cores, 63.8 GB RAM)
- **Bundle:** 60 JS chunks, 3947.5 KB raw (1330.8 KB gzip), 586.2 KB CSS; largest chunk `tabletop-Cto1SAj3.js` (332.9 KB gzip)

## Release Qualification Matrix (10 Pillars)

| Category | Status | Passed | Duration | Coverage |
| --- | :---: | :---: | ---: | --- |
| **Functional Regression** | **PASS** | 38/38 | 82.8s | Core tabletop gameplay, combat, dice, spells, books, audio, map play, and competitive feature parity. |
| **Performance Regression** | **PASS** | 3/3 | 35.4s | 12+ player scalability, 16K maps, render budgets, startup speed, and bundle size discipline. |
| **Memory Consumption** | **PASS** | 6/6 | 10.2s | Sustained memory bounds for media, maps, undo history, tables, 3D dice, and live Electron sessions. |
| **Visual Regression** | **PASS** | 8/8 | 50.3s | Multi-resolution layout, scaling, themes, desktop ergonomics, books, studio, and interactive UI polish. |
| **Multiplayer Synchronization** | **PASS** | 10/10 | 32.9s | Session security, map wire/stream sync, reconnect storms, Cloud Relay recovery, slow Wi-Fi, and mobile. |
| **Campaign Compatibility** | **PASS** | 11/11 | 67.7s | Campaign files, hooks, assets, character sheets, wizards, saving schedules, and cross-session state. |
| **Ruleset Compatibility** | **PASS** | 24/24 | 63.0s | All built-in rulesets, external pack-games, universal ruleset isolation, and combat/damage scales. |
| **Installation & Upgrades** | **PASS** | 6/6 | 26.8s | Production build, desktop module architecture, folder safety, updater policy, and content packaging. |
| **Data Recovery** | **PASS** | 6/6 | 8.8s | Atomic saves, journal replay, SHA-256 backup verification, corrupt-backup refusal, ENOSPC, and Health Check. |
| **Agent Tool Coverage** | **PASS** | 5/5 | 1.3s | 100% parity between table/tracker/Map Studio UI actions and MCP agent tools plus release QA self-checks. |

## Baseline Comparison

- Total JS gzipped delta vs baseline: +0.1% (1330.8 KB vs 1329.4 KB).
- Total suite duration vs baseline: +1.3% (340.0s vs 335.5s).

## Slowest Checks (Top 10)

| Check | Status | Duration |
| --- | :---: | ---: |
| `damage-scales-ui` | PASS | 48.7s |
| `wizard` | PASS | 33.3s |
| `turn-timer` | PASS | 17.8s |
| `sound` | PASS | 17.3s |
| `performance-ui` | PASS | 14.9s |
| `build` | PASS | 14.9s |
| `item-rejoin-ui` | PASS | 14.3s |
| `book-desktop` | PASS | 13.6s |
| `studio-tools` | PASS | 10.4s |
| `character` | PASS | 8.2s |

## Complete Check Ledger

| # | Check | Primary Pillar | Status | Duration |
| ---: | --- | --- | :---: | ---: |
| 1 | `build` | Installation & Upgrades | PASS | 14.9s |
| 2 | `adnd2e` | Ruleset Compatibility | PASS | 0.3s |
| 3 | `astra` | Ruleset Compatibility | PASS | 0.1s |
| 4 | `attack` | Functional Regression | PASS | 0.3s |
| 5 | `bfrpg-spells` | Ruleset Compatibility | PASS | 0.4s |
| 6 | `bfrpg` | Ruleset Compatibility | PASS | 0.5s |
| 7 | `bookkeeping` | Functional Regression | PASS | 2.1s |
| 8 | `cairn` | Ruleset Compatibility | PASS | 0.5s |
| 9 | `campaign-files` | Campaign Compatibility | PASS | 3.3s |
| 10 | `upgrade` | Installation & Upgrades | PASS | 0.0s |
| 11 | `cards` | Functional Regression | PASS | 0.9s |
| 12 | `cast-text` | Functional Regression | PASS | 0.2s |
| 13 | `chat` | Functional Regression | PASS | 4.6s |
| 14 | `combat-delay` | Functional Regression | PASS | 0.2s |
| 15 | `combat-display` | Functional Regression | PASS | 0.2s |
| 16 | `combat-fixes` | Functional Regression | PASS | 0.4s |
| 17 | `combat` | Functional Regression | PASS | 0.3s |
| 18 | `coverage` | Agent Tool Coverage | PASS | 0.1s |
| 19 | `desktop-modules` | Installation & Upgrades | PASS | 0.5s |
| 20 | `host-architecture` | Installation & Upgrades | PASS | 3.0s |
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
| 41 | `saving` | Campaign Compatibility | PASS | 0.8s |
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
| 56 | `map` | Functional Regression | PASS | 0.8s |
| 57 | `campaign-hooks` | Campaign Compatibility | PASS | 0.2s |
| 58 | `map-stream` | Multiplayer Synchronization | PASS | 0.0s |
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
| 73 | `pack-gates` | Ruleset Compatibility | PASS | 0.6s |
| 74 | `studio-grid` | Agent Tool Coverage | PASS | 0.2s |
| 75 | `studio-server` | Agent Tool Coverage | PASS | 1.0s |
| 76 | `content` | Installation & Upgrades | PASS | 1.0s |
| 77 | `studio-web` | Agent Tool Coverage | PASS | 0.0s |
| 78 | `5e-sheet` | Campaign Compatibility | PASS | 7.8s |
| 79 | `5e-sheet-details` | Campaign Compatibility | PASS | 4.7s |
| 80 | `performance-scale` | Performance Regression | PASS | 5.6s |
| 81 | `feature-parity` | Functional Regression | PASS | 0.8s |
| 82 | `resilience` | Multiplayer Synchronization | PASS | 4.7s |
| 83 | `disaster-recovery` | Data Recovery | PASS | 0.5s |
| 84 | `release-qualification` | Agent Tool Coverage | PASS | 0.0s |
| 85 | `dice-rails` | Functional Regression | PASS | 0.7s |
| 86 | `media-memory` | Memory Consumption | PASS | 0.2s |
| 87 | `map-memory` | Memory Consumption | PASS | 0.1s |
| 88 | `undo-memory` | Memory Consumption | PASS | 0.5s |
| 89 | `table-memory` | Memory Consumption | PASS | 0.6s |
| 90 | `startup-ui` | Visual Regression | PASS | 7.3s |
| 91 | `studio-tools` | Visual Regression | PASS | 10.4s |
| 92 | `book-desktop` | Visual Regression | PASS | 13.6s |
| 93 | `desktop-layout` | Visual Regression | PASS | 2.4s |
| 94 | `visual-polish-ui` | Visual Regression | PASS | 6.2s |
| 95 | `window-book-ux-ui` | Visual Regression | PASS | 5.2s |
| 96 | `performance-ui` | Performance Regression | PASS | 14.9s |
| 97 | `feature-parity-ui` | Visual Regression | PASS | 3.4s |
| 98 | `resilience-ui` | Multiplayer Synchronization | PASS | 7.3s |
| 99 | `disaster-recovery-ui` | Data Recovery | PASS | 1.7s |
| 100 | `character` | Campaign Compatibility | PASS | 8.2s |
| 101 | `wizard` | Campaign Compatibility | PASS | 33.3s |
| 102 | `wizard-pages` | Campaign Compatibility | PASS | 6.1s |
| 103 | `saving-ui` | Campaign Compatibility | PASS | 2.4s |
| 104 | `item-rejoin-ui` | Multiplayer Synchronization | PASS | 14.3s |
| 105 | `damage-scales-ui` | Ruleset Compatibility | PASS | 48.7s |
| 106 | `ruleset-independence-ui` | Ruleset Compatibility | PASS | 4.7s |
| 107 | `dice-memory` | Memory Consumption | PASS | 2.1s |
| 108 | `memory-ui` | Memory Consumption | PASS | 6.8s |
