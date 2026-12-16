# Maelstrom VTT — Session Handoff

> **This file now points to the authoritative Master Ecosystem Handoff: [docs/HANDOFF.md](docs/HANDOFF.md).**
>
> *(Older release-1.0 handoff notes from 2026-12-04 are preserved in git history and [docs/HANDOFF-2026-11-21.md](docs/HANDOFF-2026-11-21.md).)*

## Quick Start for Any New Session

1. Read **[docs/HANDOFF.md](docs/HANDOFF.md)** first — it covers:
   - Live published state (**`v1.4.4`**, `main @ 49f4680d`, **115/115** Release Qualification PASS, **140** MCP tools).
   - Full ecosystem map: `f:\Kraken VTT Web`, **Website & Cloud Relay** (`website/` → `maelstromvtt.com`), **GitHub & Wiki** (`krakenunbound/maelstrom-vtt`, `krakenunbound.github.io/maelstrom-vtt/`), **Discord** (`#release-notes` webhook), **Shared Converter** (`@maelstrom/kpack-tools` v0.1.5), **Maelstrom Core Rust+Tauri** (`F:\Maelstrom VTT Rust` / `F:\workspace\CoreSetup131\`), and **KPACK Maker** (`H:\data reader\` / `H:\KPACK-Maker-Share\` — read-only from Web sessions).
   - Modular architecture (`electron/table/`, `electron/map/`, `electron/importers/`, `shared/packgame/`, `src/`).
   - Exact build, qualification, dual-remote push (`origin` + `F:\workspace\mvtt-gui-dec11\source.git`), GitHub Release, and Cloudflare Worker deploy commands.
   - Standing owner rules (zero feature loss, zero visual degradation, zero ruleset hardcoding, live GUI visual verification, Windows `launch_gui` rule, never `git add -A`).
2. Consult **[AGENT.md](AGENT.md)** for the 140 MCP tools, **[CLAUDE.md](CLAUDE.md)** / **[AGENTS.md](AGENTS.md)** for coding conventions, and **[skills/README.md](skills/README.md)** before creating or converting content.
