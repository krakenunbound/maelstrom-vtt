# Maelstrom VTT — Master Ecosystem Handoff

> **Single entry point for any new AI session or developer.** Read this file first and you will know the exact state, architecture, repos, live services, sister projects, verification commands, and release runbooks across the entire Maelstrom VTT ecosystem—zero re-explaining required.

**Last updated:** 2026-12-16 · **Published Release:** **`v1.4.5`** (full audit remediation + 115/115 QUALIFIED on `main`) · **License:** PolyForm Shield 1.0.0

---

## 1. Current State Snapshot

| Metric / Surface | Live State |
| --- | --- |
| **Desktop & Web VTT (`f:\Kraken VTT Web`)** | **`v1.4.5`** live on GitHub Releases (`Maelstrom-VTT-Setup.exe`, blockmap, `latest.yml`) |
| **Runtime** | Electron `45.2.1` (`sandboxed: true`, hardware GPU) · Node `22+` (LTS CI target) · React + TypeScript + Vite |
| **Release Qualification** | **QUALIFIED — 115/115 gates PASS** across all 10 pillars ([report.html](release-qualification/latest/report.html) · [report.md](release-qualification/latest/report.md)) — separate `latest-fast/` vs `latest/` desktop reports verified by `--verify-current` |
| **Built-In MCP Agent Server** | **140 MCP tools** (`electron/agent/tools.cjs`), 100% UI-to-tool coverage enforced by `npm run coverage`, plus in-app GM Assistant |
| **Shared Converter Package** | **`@maelstrom/kpack-tools` v0.1.5** (`packages/kpack-tools/`), hardened across **423 real FG modules + 5 FG campaigns** (0 crashes, 0 blocked, 0 missed XML record nodes, 362/423 clean pass) |
| **Website & Cloud Relay** | **[maelstromvtt.com](https://maelstromvtt.com)** · Cloudflare Worker `maelstromvtt-web` (`TableRelay` Durable Object with `192 KB` WS chunking + `maelstrom-lobby` D1) |
| **GitHub Repo & Wiki** | **[github.com/krakenunbound/maelstrom-vtt](https://github.com/krakenunbound/maelstrom-vtt)** · **[Wiki (GitHub Pages)](https://krakenunbound.github.io/maelstrom-vtt/)** · **[Creator Guide](https://krakenunbound.github.io/maelstrom-vtt/creator-guide.html)** |
| **Discord Community** | **[discord.gg/8jj4v8UdXr](https://discord.gg/8jj4v8UdXr)** · Auto-posts `#release-notes` via `.github/workflows/discord-release.yml` on every published GitHub Release |
| **YouTube Channel** | **[youtube.com/@MaelstromVTT](https://www.youtube.com/@MaelstromVTT)** |

---

## 2. Complete Ecosystem Map

Everything that touches Maelstrom VTT lives in one of these repositories, folders, or cloud services:

| Component | Location / URL | Owner / Role | Rules & Boundaries |
| --- | --- | --- | --- |
| **Maelstrom VTT (Main Web + Electron App)** | `f:\Kraken VTT Web` | Primary desktop GM host + browser player VTT + Map Studio + built-in MCP server + bundled open-content games | Primary active workspace. Push commits & tags to **both** remotes (`origin` + bare mirror below). |
| **GitHub Remote (`origin`)** | `https://github.com/krakenunbound/maelstrom-vtt.git` | Public repo, Releases (`latest.yml` auto-updater feed), GitHub Actions (`wiki.yml`, `discord-release.yml`), Issues | Authenticated via `gh` CLI on this PC. Releases are full releases (`releaseType: "release"`, never `--prerelease`). |
| **Local Bare Git Mirror** | `F:\workspace\mvtt-gui-dec11\source.git` | Local backup mirror of `main` and release tags | **Always push to both** `origin` and `F:\workspace\mvtt-gui-dec11\source.git` after committing or tagging. |
| **Website & Cloud Relay** | `f:\Kraken VTT Web\website\` → `https://maelstromvtt.com` & `www.maelstromvtt.com` | Cloudflare Worker `maelstromvtt-web`: static site (`public/`), Find-a-Game lobby (`src/worker.js` + D1 `maelstrom-lobby` `f1d02428-ef12-47ee-ac56-4ada1e5fbb0a`, daily cron `17 4 * * *` prunes 60-day stale listings), and `TableRelay` Durable Object (`src/relay.js`) | Deploy via `npx wrangler deploy` inside `website/`. Marketing images live in `website/public/img/` (keep synced with `docs/screenshots/`). |
| **GitHub Pages Wiki & Built-In Help Books** | Source: `docs/wiki/**` → Live: `https://krakenunbound.github.io/maelstrom-vtt/` + `games/packs/Any/*.kpack` | Single Markdown source builds (1) GitHub Pages Wiki, (2) standalone `docs/creator-guide/index.html`, and (3) two auto-loaded `.kpack` manuals (`User & GM Guide`, `Module & Creator Manual`) | Rebuild & check locally with `npm run docs:build && npm run docs:check`. Pushing `docs/wiki/**` to `main` triggers `.github/workflows/wiki.yml` automatically. |
| **Discord `#release-notes`** | `https://discord.gg/8jj4v8UdXr` · `.github/workflows/discord-release.yml` | Automatically posts an embed to `#release-notes` via `DISCORD_RELEASE_WEBHOOK` secret whenever a GitHub Release is published | Truncates body at **3,800 characters**—always put the most important highlights in the opening paragraph and top bullets of release notes. |
| **Shared Converter Package (`@maelstrom/kpack-tools`)** | `f:\Kraken VTT Web\packages\kpack-tools\` (v0.1.5) | Headless Node CLI & API (`index.cjs`, `cli.cjs`) for KPACK v3 / `game.json` v2 inspection, FG/Foundry compilation, verification, and ruleset validation/smoke testing | Shared contract between Maelstrom Web and Maelstrom Core. Tested standalone outside the repo tree via `npm run stage5b`. |
| **Maelstrom Core (Rust + Tauri Sister Project)** | `F:\Maelstrom VTT Rust` · Handoff dir: `F:\workspace\CoreSetup131\` | Parallel Rust + Tauri CoreRPG-style VTT developed with Codex/ChatGPT, sharing the exact **KPACK v3 + `game.json` v2** format | Coordinated via Stage 5B artifacts in `F:\workspace\CoreSetup131\Maelstrom-Stage-5B-Web-Handoff.zip`. Do **not** modify `F:\Maelstrom VTT Rust` unless explicitly asked. |
| **KPACK Maker (Companion Python App)** | Working: `H:\data reader\` · Clean shareable build: `H:\KPACK-Maker-Share\` | Local Windows Python 3.11 web app (`start_reader.bat`, port `8124`) for FG Store/Forge downloads, ZipCrypto `.dat` vault decryption, PDF→KPACK conversion (optional Gemini Decision 2 + Flash OCR), and zero-hardcoding `game.json` synthesis (`app/game_synth.py`). Calls `F:\Kraken VTT Web` for `kpack-check.mjs` and FG parsing. | **DO NOT edit files in `H:\data reader` or `H:\KPACK-Maker-Share` from Maelstrom Web sessions** (owned by sibling conversation `020544b6-6301-4e71-b49d-e1f338c2f87a`). Read-only inspection and corpus testing against `H:\data reader\export\` (423 FG modules + 5 live FG campaigns) are welcome. Never copy/commit `config.json` or `README_VAULT_EXPORT.md`. |
| **User PDF & Reference Libraries** | `G:\TTRPG Books (pdf)\VTT Assets & Tools` · `G:\TTRPG Books (pdf)\VTT Conversions & Reference` | User's personal PDFs & reference assets | Personal licensed content—never commit to git. For PDF conversion inside Maelstrom, follow [skills/pdf-to-kpack/SKILL.md](../skills/pdf-to-kpack/SKILL.md). |

---

## 3. Architecture & Subsystem Map (`f:\Kraken VTT Web`)

Maelstrom uses a **two-process Electron host + shared React/TypeScript renderer** architecture:
- **`electron/main.cjs`** — Lightweight window shell: creates/manages Electron BrowserWindows, native pop-out windows, OS dialogs, encrypted assistant API keys, and forwards all tabletop work to the backend. Never put heavy work here.
- **`electron/backend.cjs`** — Electron utility process: hosts the table server, campaign lifecycle, pack indexing, worker-thread conversions (`packWorker.cjs`), MCP server, and in-app DM Assistant.

### Modular Host Layers (0 circular dependencies, enforced by `npm run check:project`)

| Subsystem | Entry Point | Modular Files & Responsibilities |
| --- | --- | --- |
| **Table Server** | `electron/tableServer.cjs` (~1,512 lines) | `electron/table/`: `sessions.cjs` (WS auth/join, lingering, per-seat reconnect tokens, bans, presence), `wsDispatch.cjs`, `combatHandlers.cjs` (tracker/effects/turn timer), `mapHandlers.cjs`, `traps.cjs`, `chat.cjs`, `books.cjs`, `triggers.cjs`, `permissions.cjs`, `torches.cjs` (ruleset-driven light/fuel timers), `audio.cjs`, `http.cjs`, `sessionLog.cjs`, `quickSlots.cjs`, `itemReceipts.cjs`, `votes.cjs`, `chatHistory.cjs`. |
| **Map Engine** | `electron/mapState.cjs` (~839 lines) | `electron/map/`: `lighting.cjs` (day/night clock, sunlight spill, darkness, senses, item lights), `vision.cjs` (per-seat LOS polygons & fog of war), `movement.cjs` (tokens, wall collision, pathing, trap holds), `walls.cjs` (walls/doors/windows/Studio sync), `layersOps.cjs` (sounds, regions, drawings, FX, tiles, labels, mask), `templates.cjs`, `savedMap.cjs`, `wallsClean.cjs`. |
| **Importers & Smart Import** | `electron/importers/` + `electron/packWorker.cjs` | `smartScan.cjs` (auto-detects FG `.mod`/unpacked folders/campaigns, Foundry modules/worlds, Roll20 exports, UVTT maps, Dungeondraft packs, `.kpack`), `fgModule.cjs`, `fgCampaign.cjs`, `foundryModule.cjs`, `foundryWorld.cjs`, `roll20.cjs`, `kpack.cjs`. Writes structured `PackConversionReport` + persistent `<userData>/logs/conversions.log`. |
| **Shared KPACK Engine** | `packages/kpack-tools/` | Standalone `@maelstrom/kpack-tools` v0.1.5 (`index.cjs`, `cli.cjs`, bundled `runtime/`) implementing Stage 5B KPACK v3 (`navigation.json`, `data.scene` v1, provenance) and `game.json` v2 validation/smoke testing. |
| **Ruleset Independence** | `shared/packgame/` + `shared/<id>/` | External core `.kpack` books define entire games in `game.json` v2 (sheets, dice tray, derived stats, checks, damage scales, initiative, bookkeeping durations, wizard steps, sidebar) with **zero engine code edits**. Built-in rulesets (`siege`, `dnd5e`, `dnd35`, `pfrpg`, `adnd2e`, `bfrpg`, `astra`, `cairn`, `fate`, `forged`, `ironsworn`, `mgt2`) use manifests + `electron/combat/` hooks. |
| **Bookkeeping & Lights** | `shared/bookkeeping/`, `electron/bookkeeping.cjs`, `electron/table/torches.cjs`, `src/bookkeeping/Supplies.tsx` | Ruleset-driven ammo, consumables, rations/water, encumbrance, rests, and stateful `Light` → `Extinguish` → `Relight` toggle with 60s/0-round accidental-click fuel refund and pause/snuff remaining-time preservation. |
| **Data Reliability & Saving** | `electron/saving/`, `electron/campaigns.cjs` | Priority-tiered atomic saves, write-ahead journal replay, SHA-256 backup integrity checks, corrupt-backup refusal, disk-full (`ENOSPC`) handling, and Campaign Health Check UI. |
| **Renderer UI** | `src/` | Shared React+TS tabletop for both GM Electron desktop and browser players. Key files: `ui/Windows.tsx` (single-layer z-order + persistent Pin/Always-on-top + OS pop-outs), `books/Books.tsx` (FG-style two-pane Reference Manual), `books/SmartImportPanel.tsx` (color-coded Clean/Review/Failed conversion reports & `Conversion Log`), `table/MapView.tsx` + `table/map/*`, `table/MapEditor.tsx` + `table/editor/*` (`Alt` freehand wall tracing, wall/floor presets), `dice/DiceLayer.tsx`, `session/useSession.ts`. Full index in [desktop-modules.md](desktop-modules.md). |
| **Map Studio** | `studio/web/` + `electron/studio/server.cjs` | Built-in dungeon/battle-map creator with wall/floor presets, procedural generator, `Alt` freehand tracing, lighting/weather/regions, reusable assemblies, and one-click `Save to Kraken`. |
| **MCP Agent Server** | `electron/agent/` | `tools.cjs` (140 tools), `mcp-stdio.cjs` (external MCP bridge registered in `.mcp.json`), `codeMode.cjs` (`kraken_code` sandbox). |

> **Critical coverage invariant (`scripts/check-coverage.mjs`):** Every kebab-case `case "foo-bar":` label in `electron/tableServer.cjs` or `electron/table/*.cjs` is scanned against `kraken_combat`'s action enum. Keep combat action switches strictly in `electron/table/combatHandlers.cjs` and use `if/else` or dispatch maps in all other `electron/table/*.cjs` files.

---

## 4. Build, Test, Qualification & Release Runbook

### Daily Development & Targeted Checks

```powershell
# Typecheck + production frontend build
npm run build

# Architectural boundaries (0 circular deps, strict layer direction) + manifest checks
npm run check:project
npm run coverage

# Shared Stage 5B KPACK v3 / game.json v2 conformance + standalone ZIP tests
npm run stage5b

# Rebuild & validate both built-in documentation books, Creator Guide, and Wiki
npm run docs:build
npm run docs:check

# Targeted domain checks (see package.json for full list)
npm run bookkeeping
npm run bookkeeping-ui
npm run smart-import
npm run smart-import-ui
npm run migration-hub
npm run universal-ruleset
```

### Full Release Qualification (115 Gates, 10 Pillars)

```powershell
# Headless fast pass (~2 min)
npm run qualify:fast

# Full desktop + Electron GUI qualification (~6 min; updates docs/release-qualification/latest/)
npm run qualify

# Refresh baseline.json after intentional bundle/suite updates
npm run qualify:baseline
```

### Cutting & Publishing a Full Release (Only When Asked by the User)

1. **Pre-flight:** Verify `npm run build`, `npm run coverage`, `npm run stage5b`, `npm run docs:build && npm run docs:check`, and `npm run qualify` (or targeted checks + live GUI check).
2. **Bump version** (never use `npm run bump` for full semver—it appends `-beta.N`):
   - Edit `"version"` in `package.json` AND `package-lock.json` (both top-level `"version"` and `packages[""].version`).
   - Update `CHANGELOG.md` (turn `## Next` into `## X.Y.Z: <title>` with a punchy opening summary for Discord's 3,800-char embed, and add an empty `## Next` above it).
   - Update `docs/wiki/release-notes.md` (mark new version `(latest)`, remove `(latest)` from previous) and `README.md` top callout.
   - Update `website/public/index.html` version eyebrow (`Free · Windows and Linux · X.Y.Z`) and any changed copy/screenshots.
   - Run `npm run docs:build && npm run docs:check`.
3. **Commit & tag (explicit paths only — NEVER `git add -A`):**
   ```powershell
   git add package.json package-lock.json CHANGELOG.md README.md docs/wiki/release-notes.md website/public/index.html ...
   git commit -m "Release X.Y.Z: <concise summary>"
   git tag vX.Y.Z
   git push origin main
   git push origin vX.Y.Z
   git push "F:\workspace\mvtt-gui-dec11\source.git" main
   git push "F:\workspace\mvtt-gui-dec11\source.git" vX.Y.Z
   ```
4. **Build Windows NSIS Installer:**
   ```powershell
   npm run exe
   ```
   Outputs to `release/`:
   - `release/Maelstrom-VTT-Setup.exe`
   - `release/Maelstrom-VTT-Setup.exe.blockmap`
   - `release/latest.yml`
   *(Warning: `scripts/copy-exe.mjs` also copies a local convenience file `Maelstrom VTT Setup.exe` with spaces in the repo root. **NEVER upload the spaced copy**—`electron-updater` requires exact `Maelstrom-VTT-Setup.exe`!)*
5. **Publish GitHub Release (triggers Discord `#release-notes` automatically):**
   ```powershell
   gh release create vX.Y.Z `
     release/Maelstrom-VTT-Setup.exe `
     release/Maelstrom-VTT-Setup.exe.blockmap `
     release/latest.yml `
     --title "X.Y.Z — <short title>" `
     --notes-file <notes.md> `
     --latest
   ```
   Verify both GitHub Actions workflows succeed: `gh run list --limit 5` (`Discord release notes` + `Wiki`).
6. **Deploy Website & Cloud Relay (whenever `website/` changed):**
   ```powershell
   cd website
   npx wrangler deploy
   ```
7. **(Optional) Linux Build (inside WSL on its native Linux filesystem, never `/mnt/f`):**
   Copy clean repo into WSL home (`~/maelstrom-build`), run `npm ci && npm run linux`, and attach the `.AppImage` + `.deb` to the GitHub Release.

---

## 5. Living Documentation & Skills Index

| Document | Purpose |
| --- | --- |
| [docs/HANDOFF.md](HANDOFF.md) | **This file** — master ecosystem map, status, architecture, runbook, and guardrails |
| [AGENTS.md](../AGENTS.md) & [CLAUDE.md](../CLAUDE.md) | Concise coding-agent rules, skill triggers, and verification invariants |
| [AGENT.md](../AGENT.md) | Complete reference for all **140 MCP agent tools**, `kraken_code`, and built-in game engines |
| [docs/development.md](development.md) | Dev setup, test suites, directory layout, ground rules, and deploy notes |
| [docs/desktop-modules.md](desktop-modules.md) | Renderer (`src/`) and host (`electron/table/`, `electron/map/`) module ownership & lifetimes |
| [docs/project-brief.md](project-brief.md) | Product goals, key engineering decisions, and release milestones |
| [docs/kpack-format.md](kpack-format.md) | Technical `.kpack` Format v3 contract (including Stage 5B `navigation.json` & `data.scene` v1) |
| [docs/feature-owners.md](feature-owners.md) | Ruleset manifest feature ID registry & source exports |
| [docs/combat-rulesets.md](combat-rulesets.md) | Combat hook architecture across all rulesets |
| [docs/pack-games.md](pack-games.md) & [docs/wiki/ruleset-reference.md](wiki/ruleset-reference.md) | Declarative `game.json` v2 reference & external ruleset examples |
| [docs/adapting-content.md](adapting-content.md) | Guide for bringing any content format into Maelstrom |
| [docs/release-qualification/latest/report.md](release-qualification/latest/report.md) | Latest 115-gate Release Qualification report (+ interactive `report.html`) |
| [docs/report-card-1.4.0.md](report-card-1.4.0.md) | 10-category maturity report card (`98.2 / 100 A+`) |
| [skills/README.md](../skills/README.md) | Authoritative guides for PDF conversion, FG/Foundry migration, dice sets, sounds, maps, adventures, and rulesets |
| [docs/wiki/](wiki/) | Source Markdown for the GitHub Pages Wiki and both auto-loaded in-app documentation `.kpack` books |

---

## 6. Standing Owner Rules & Guardrails

1. **Three Non-Negotiable Principles:** (a) Zero feature loss, (b) Zero visual degradation, (c) Zero unexplained performance regression.
2. **True Ruleset Independence (No Hardcoding):** Never hardcode game-specific mechanics, dice, sheet layouts, rest recovery, or consumable/light durations in core VTT code. Always read them from the active ruleset manifest (`shared/<id>/manifest.mjs`) or external `game.json` v2 pack (`shared/packgame/`).
3. **Real GUI Testing & Visual Inspection:** For any user-facing change, do not rely on headless/unit tests alone. Test the real workflow in Electron (automated GUI scripts use `startKraken` from `scripts/studio-agent-harness.mjs`) and inspect screenshots carefully for contrast, clipping, z-order, and UX feel.
4. **Windows Visible App Launches:** Whenever launching visible Windows GUI apps (Electron, browsers, etc.) on the user's desktop, **always use `desktop-launch:launch_gui`**, never `run_command` (which traps GUI apps inside an isolated `WinSta0\exebox-*` desktop).
5. **Single-Layer Windowing Expectation:** Opening any link, record, image, sheet, or wizard must bring it cleanly **on top** (not behind other windows, and never hiding sibling windows). Always-on-top is strictly opt-in via the Pin button.
6. **Git Hygiene & Unrelated Local Tree Edits:**
   - **Never run `git add -A`.** Stage explicit paths only.
   - Always push to **both** `origin` and `F:\workspace\mvtt-gui-dec11\source.git`.
   - Never commit commercial `.kpack` files, API keys, `config.json`, or personal paths (`C:\Users\...`).
   - *Local working tree note (as of 2026-12-16):* Uncommitted sibling-session edits exist in `skills/pdf-to-kpack/*` and `src/setup/SetupScreen.tsx` (plus scratch files in root). Leave them completely untouched unless the user explicitly asks to work on them.
7. **Sibling Project Boundaries:**
   - Do **not** modify files in `H:\data reader\` or `H:\KPACK-Maker-Share\` (managed by sibling conversation `020544b6-6301-4e71-b49d-e1f338c2f87a`).
   - Do **not** modify files in `F:\Maelstrom VTT Rust` unless asked; keep `packages/kpack-tools/` and `F:\workspace\CoreSetup131\Maelstrom-Stage-5B-Web-Handoff.zip` in sync when changing the shared KPACK v3 / `game.json` v2 converter.
8. **Release Cadence:** Cut and publish releases only at major milestones or when the user explicitly requests one.

---

## 7. Recent Milestone Timeline (`1.4.0` → `1.4.4`) & Next Opportunities

### Delivered Milestones
- **`v1.4.0` (2026-12-14):** Completed the 8-priority maturity push (`90.4 → 98.2 / 100 A+`): decomposed `tableServer.cjs` & `mapState.cjs` into modular `electron/table/*` and `electron/map/*`, proved zero-engine-edit ruleset independence, multi-resolution visual polish, 12-player/16K-map performance & bounded memory, competitive parity, browser/WAN resilience, Campaign Health Check & atomic disaster recovery, and launched the 10-pillar Release Qualification System.
- **`v1.4.1` (2026-12-15):** Single-layer windowing & persistent Pin / Always-on-top, Fantasy Grounds-style Reference Manual & clean image window strip (`Put on table`, `Share`, `Full screen`), Map Studio wall/floor presets + `Alt` freehand wall tracing, refreshed full-screen website & GitHub screenshots.
- **`v1.4.2` (2026-12-15):** Unified Start-Screen Migration Hub + Smart Folder Importer (`Modules > Import`), Stage 5B shared KPACK v3 / `game.json` v2 contract & standalone `@maelstrom/kpack-tools` package aligned with Codex's Rust Core conformance suite.
- **`v1.4.3` (2026-12-15):** Full 4-wave bug hunt (Cloud Relay `192 KB` WS chunking, per-seat reconnect security, importer & combat edge cases, UI polish), refreshed `115/115` Release Qualification baseline, and updated docs/website/wiki.
- **`v1.4.4` (2026-12-16):** Ruleset-driven light/fuel RAW durations + stateful `Light` / `Extinguish` / `Relight` toggle with 60s/0-round grace refund + C&C `count=0` fix; color-coded Smart Import Clean/Review/Failed outcome filter pills, expandable conversion report cards, and persistent `<userData>/logs/conversions.log`; `@maelstrom/kpack-tools` v0.1.5 hardened across **423 real FG modules + 5 FG campaigns** (0 crashes, 0 blocked, 0 missed XML nodes).

### Natural Next Opportunities (Wait for User Direction)
- **Live Playtest Feedback on `v1.4.4`:** The user is updating locally to test `v1.4.4` in real game-night workflows (Smart Import on real modules, C&C / 3.5E / 5E play, lights/supplies, Map Studio, multiplayer).
- **Linux `v1.4.4` Packaging:** Build and attach `.AppImage` and `.deb` to the GitHub Release via WSL if desired.
- **Stage 5B Native Rust Core Parity:** Continue syncing `@maelstrom/kpack-tools` / `Maelstrom-Stage-5B-Web-Handoff.zip` with Codex as the Rust/Tauri native reader progresses.
- **Optional Future Polish:** Windows EV code-signing certificate (eliminates SmartScreen prompt), built-in royalty-free music tracks for sound packs (deferred by user for now), and ongoing GM onboarding/migration smoothing.
