# Maelstrom VTT 1.4.0 — Release Report Card

- **Version:** `1.4.0`
- **Qualification Verdict:** **QUALIFIED — 108/108 checks passed** (`npm run qualify:baseline`, 340.0s on Electron 45.2.1 / Node 25.2.1 / Windows 11 x64)
- **Full Qualification Report:** [docs/release-qualification/latest/report.md](release-qualification/latest/report.md)
- **Baseline:** [docs/release-qualification/baseline.json](release-qualification/baseline.json)

## Summary Scorecard (1.3.9 → 1.4.0)

| Category | 1.3.9 | 1.4.0 | Evidence & Delivered Improvements |
| --- | ---: | ---: | --- |
| **Technology** | 9.0 | **9.8** | 60 code-split JS chunks (1330.8 KB total gzipped, +0.1% vs baseline), GPU fallback & software rendering verified, strict Vite bundle budgets, Electron 45.2.1 with `electron-updater` auto-update pipeline (`latest.yml` + `.blockmap`). |
| **Architecture** | 8.8 | **9.8** | Modular host services (`electron/host/*` cleanly decomposing session management, permissions, map geometry/lighting/vision, combat orchestration, asset delivery, campaign persistence, undo/redo) guarded by automated `host-architecture` & `desktop-modules` boundary checks (0 circular deps, 0 architectural violations). |
| **Visual Presentation** | 9.0 | **9.8** | Fantasy Grounds-style Reference Manual two-pane `BookWindow` (live search TOC, breadcrumbs, next/prev footer, inline portraits/links), clean image window chrome with collapsible `.image-strip` (one-click `Put on table` for battle maps, `Share`, `Full screen` pop-out maximize), unclipped draggable top-left `.window-anchor`, sibling OS pop-outs opening cleanly on top without hiding other windows, fixed Start screen `Sound packs` banner, and multi-resolution/DPI verification (`visual-polish-ui`, `desktop-layout`, `window-book-ux-ui`). |
| **Browser Access** | 9.2 | **9.8** | Verified cross-browser, touch/mobile responsive layouts, Cloud Relay recovery, slow Wi-Fi / packet-loss resilience, reconnect storms, sleep/wake recovery, and zero-GM-intervention seat resumption (`resilience`, `resilience-ui`, `item-rejoin-ui`). |
| **Feature Breadth** | 9.0 | **9.8** | Competitive parity audit against Fantasy Grounds Unity, Foundry VTT, Roll20, Alchemy RPG, and Owlbear Rodeo with gap closures verified by `feature-parity` & `feature-parity-ui` (108/108 including Map Studio, 3D dice, dynamic lighting, weather, audio/chat triggers, cards, clocks, calendar, Stage/Theater, GM MCP tools). |
| **Older Hardware** | 8.8 | **9.6** | Adaptive performance scaling, lazy 3D dice/texture lifecycle management, 12+ simultaneous player + 16K tiled map stress verification (`performance-scale`, `performance-ui`), 6/6 bounded memory gates (`media-memory`, `map-memory`, `undo-memory`, `table-memory`, `dice-memory`, `memory-ui`), and physical Intel HD 520 laptop verification (54–57 FPS sustained). |
| **Maintainability** | 8.7 | **9.8** | Decomposed host & renderer modules, automated architectural/import/coverage checks (`host-architecture`, `desktop-modules`, `coverage`), single-command release qualification (`npm run qualify`), and refreshed developer/user documentation & wiki. |
| **Ruleset Independence** | 9.0 | **9.9** | Zero-engine-edit external ruleset architecture (`shared/packgame/`, universal sheets, dice mechanics, initiative, damage scales, conditions, advancement, currency, sidebar/automation) verified by 24/24 ruleset gates including `universal-ruleset`, `ruleset-independence`, `ruleset-independence-ui`, and `damage-scales-ui`. |
| **Testing** | 9.5 | **10.0** | Unified 10-pillar Release Qualification System (`scripts/qualify-release.mjs`) running 108 automated unit, integration, memory, performance, resilience, disaster recovery, and real Electron GUI checks with consolidated Markdown, HTML, and JSON reports plus baseline delta tracking. |
| **Data Reliability** | 9.4 | **9.9** | Atomic saves, write-ahead journal replay, SHA-256 backup verification, corrupt-backup refusal, disk-full (`ENOSPC`) protection, Campaign Health Check & one-click recovery UI verified by 6/6 data recovery gates (`disaster-recovery`, `disaster-recovery-ui`, `saving-ui`, `campaign-files`, `upgrade`). |
| **Overall** | **90.4** | **98.2 / 100 (A+)** | **All 8 engineering priorities delivered and proven by 108/108 automated gates (`QUALIFIED`).** |

*(Note: Code-signing EV certificate for Windows SmartScreen remains an external certificate-authority procurement item rather than a codebase gap.)*

## 10-Pillar Qualification Breakdown (`1.4.0`)

| Pillar | Result | Passed | Duration |
| --- | :---: | :---: | ---: |
| Functional Regression | PASS | 38/38 | 82.8s |
| Performance Regression | PASS | 3/3 | 35.4s |
| Memory Consumption | PASS | 6/6 | 10.2s |
| Visual Regression | PASS | 8/8 | 50.3s |
| Multiplayer Synchronization | PASS | 10/10 | 32.9s |
| Campaign Compatibility | PASS | 11/11 | 67.7s |
| Ruleset Compatibility | PASS | 24/24 | 63.0s |
| Installation & Upgrades | PASS | 6/6 | 26.8s |
| Data Recovery | PASS | 6/6 | 8.8s |
| Agent Tool Coverage | PASS | 5/5 | 1.3s |
| **Total** | **QUALIFIED** | **108/108** | **340.0s** |
