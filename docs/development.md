# Developing Maelstrom VTT

> **New session or ecosystem overview?** Start with [docs/HANDOFF.md](HANDOFF.md) — it covers the full ecosystem (VTT desktop/web, `maelstromvtt.com` Cloudflare Worker & Cloud Relay, GitHub/Wiki/Discord, `@maelstrom/kpack-tools`, Rust Core, and KPACK Maker).

## Setup

Windows or Linux, Node.js 22 or newer, Git.

```bash
npm install
npm run build        # typecheck (tsc --noEmit) and build the interface into dist/
npm start            # open the app on the last build (on Windows via AI agent, use desktop-launch:launch_gui)
npm run dev          # the interface alone in a browser, with hot reload
npm run exe          # build Windows NSIS installer into release/Maelstrom-VTT-Setup.exe + latest.yml
npm run linux        # build Linux AppImage and .deb (on Linux or inside WSL)
```

`Maelstrom VTT.bat` (Windows) runs install, build-when-changed, and launch in one click.

To build the Linux packages from Windows, copy the source into a WSL distribution's own file system (not `/mnt/c`), then run `npm ci` and `npm run linux` there; the packages land in its `release/` folder.

## Verification & release qualification

- `npm run qualify` — **Unified 10-pillar, 115-gate Release Qualification suite** (`scripts/qualify-release.mjs`), writing Markdown, JSON, and interactive HTML reports to `docs/release-qualification/latest/report.html`. Use `npm run qualify:fast` for headless-only checks and `npm run qualify:baseline` when refreshing `docs/release-qualification/baseline.json`.
- `npm run coverage` — Fails when any table message, combat tracker action, or Map Studio control has no MCP agent tool, or when a ruleset manifest is out of sync (see [AGENT.md](../AGENT.md)).
- `npm run check:project` — Enforces modular host architecture (`scripts/check-host-architecture.mjs`: 0 circular deps, strict layer direction) and renderer module boundaries (`scripts/check-desktop-modules.mjs`).
- `npm run stage5b` — Runs the shared KPACK v3 / `game.json` v2 conformance fixtures and tests the standalone `@maelstrom/kpack-tools` release ZIP outside the repo tree.
- `npm run docs:build && npm run docs:check` — Rebuilds and verifies both auto-loaded built-in documentation books (`games/packs/Any/*.kpack`), the standalone Creator Guide (`docs/creator-guide/index.html`), and the wiki site output.
- One feature at a time: `npm run <name>`, such as `bookkeeping`, `bookkeeping-ui`, `smart-import`, `smart-import-ui`, `migration-hub`, `universal-ruleset`, `descending-ui`, `astra-ui`, `combat`, `map`, `records-ui`, `studio-tools` (`package.json` lists them all).
- `KRAKEN_WINDOW_AT=x,y` places a test run's window (e.g. on a second monitor).
- `KRAKEN_WINDOW_QUIET=1` opens a test run's window without taking focus while keeping Chromium timers/rendering at full speed.
- `npm run close-test-windows` (`-- --dry` lists first) closes stray temporary test Electron windows without touching your own Maelstrom app.
- Stuck in full screen? `F11` always exits full screen; `Alt+F4` closes the window.

Tests that need licensed content (Fantasy Grounds modules) skip themselves when it is not on the machine.

## How it is laid out

| Where | What |
|---|---|
| `electron/` | The host: `main.cjs` (Electron window shell, dialogs, pop-outs), `backend.cjs` (utility process: table server, campaigns, packs, books, agent bridge, assistant), `tableServer.cjs` (composition root), `mapState.cjs` (scene store), `combat.cjs`, `records.cjs`, `bookkeeping.cjs`, `packWorker.cjs` |
| `electron/table/` | Modular table host services: `sessions.cjs`, `wsDispatch.cjs`, `combatHandlers.cjs`, `mapHandlers.cjs`, `traps.cjs`, `chat.cjs`, `books.cjs`, `triggers.cjs`, `permissions.cjs`, `torches.cjs`, `audio.cjs`, `http.cjs`, `sessionLog.cjs`, `quickSlots.cjs`, `itemReceipts.cjs`, etc. |
| `electron/map/` | Modular map services: `lighting.cjs`, `vision.cjs`, `movement.cjs`, `walls.cjs`, `layersOps.cjs`, `templates.cjs`, `savedMap.cjs`, `wallsClean.cjs` |
| `electron/importers/` | Smart Folder Importer & converters: `smartScan.cjs`, `fgModule.cjs`, `fgCampaign.cjs`, `foundryModule.cjs`, `foundryWorld.cjs`, `roll20.cjs`, `kpack.cjs` |
| `electron/agent/` | Built-in 140-tool MCP server (`tools.cjs`, `mcp-stdio.cjs`, `codeMode.cjs`) |
| `packages/kpack-tools/` | Standalone headless `@maelstrom/kpack-tools` package (v0.1.5) — shared KPACK v3 / `game.json` v2 compiler, inspector, verifier & ruleset validator consumed by both Maelstrom Web and Maelstrom Core (Rust/Tauri) |
| `shared/` | Shared rules engines & utilities used by both host and browser: `packgame/` (universal external `game.json` v2 rulesets), `bookkeeping/`, `actions/`, `packs/`, `map/`, `siege/`, `dnd5e/`, `dnd35/`, `pfrpg/`, `adnd2e/`, `bfrpg/`, `astra/`, `cairn/`, `fate/`, `forged/`, `ironsworn/`, `mgt2/` |
| `src/` | React + TypeScript interface shared by the GM's Electron desktop and players' browsers (see [desktop-modules.md](desktop-modules.md)) |
| `games/` | Maelstrom's open-content games & bundled SRDs built into `.kpack` files (`npm run build-packs`); see [games/README.md](../games/README.md) |
| `website/` | `maelstromvtt.com` Cloudflare Worker (`maelstromvtt-web`): static marketing site (`public/`), Find-a-Game D1 lobby (`maelstrom-lobby`), and chunked `TableRelay` Durable Object (`src/relay.js`). Deploy with `npx wrangler deploy` from `website/`. |
| `docs/wiki/` | Source Markdown for the GitHub Pages Wiki (`https://krakenunbound.github.io/maelstrom-vtt/`, auto-deployed by `.github/workflows/wiki.yml`) and the two built-in documentation `.kpack` books |
| `scripts/` | Automated checks (`check-*.mjs`, `verify-*.mjs`), release qualification (`qualify-release.mjs`), pack tools (`kpack-*.mjs`), and doc builders |

## Ground rules

- **No game rules hardcoded in the core.** Rulesets sit on the core as Fantasy Grounds' sit on CoreRPG — either via built-in manifests (`shared/<id>/manifest.mjs`) or external `game.json` v2 packs (`shared/packgame/`). Even light/consumable durations and rest recovery must come from the active ruleset.
- **The host decides.** Every change goes through the host, which checks permissions and sends each player only what their seat may see.
- **Clean room.** Maelstrom reproduces how tabletops behave, never their code. Never commit licensed books, `.kpack` binaries from commercial content, API keys, or personal paths.
- **Every action is a tool, with a test.** Enforced by `npm run coverage`.
- **Fast & non-blocking.** Heavy work stays in `backend.cjs` or worker threads (`packWorker.cjs`), never in `main.cjs`.
- **Dual-remote git hygiene.** Always stage explicit paths (never `git add -A`) and push commits/tags to both `origin` (`github.com/krakenunbound/maelstrom-vtt`) and the local bare mirror `F:\workspace\mvtt-gui-dec11\source.git`.

## Website, Wiki, Discord & Screenshots

- **Website (`maelstromvtt.com`):** Run `npx wrangler deploy` inside `website/`.
- **Wiki (`krakenunbound.github.io/maelstrom-vtt/`):** Automatically rebuilt and published by `.github/workflows/wiki.yml` whenever `docs/wiki/**`, `docs/screenshots/**`, or `scripts/build-wiki.mjs` changes on `main`.
- **Discord `#release-notes`:** Automatically posted by `.github/workflows/discord-release.yml` whenever a GitHub Release is published (first 3,800 chars of release notes).
- **Screenshots:** `node scripts/readme-shots.mjs` captures full-screen tabletop screenshots into `docs/screenshots/`; copy matching WebP versions into `website/public/img/` when updating marketing shots.

See [HANDOFF.md](HANDOFF.md) for the full release runbook and sibling-project map.
