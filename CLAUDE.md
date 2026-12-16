# Notes for coding agents

**Start every new session with [docs/HANDOFF.md](docs/HANDOFF.md)** for the complete current state of the Maelstrom ecosystem (desktop/web VTT, website & Cloud Relay, GitHub/Wiki/Discord, shared `@maelstrom/kpack-tools`, Rust Core sister project, and KPACK Maker).

Maelstrom's 140 built-in MCP agent tools are documented in [AGENT.md](AGENT.md); architecture and module boundaries are in [docs/desktop-modules.md](docs/desktop-modules.md); the historical plan and progress log are in [PLAN.md](PLAN.md).

## Guides for making content

Every kind of content (dice, dice towers, sounds, tokens and portraits, decals,
wallpapers, GM icons, maps, PDF, Fantasy Grounds and Foundry conversions, original
adventures, rulesets) has one guide in [skills/](skills/README.md). Follow it.

## Converting a PDF into a pack

Read [skills/pdf-to-kpack/SKILL.md](skills/pdf-to-kpack/SKILL.md) from disk before starting or resuming.
It is the sole procedure, including how to handle a game that Maelstrom does not yet list.

## Converting a Fantasy Grounds book into a pack

[skills/fg-to-kpack/SKILL.md](skills/fg-to-kpack/SKILL.md) is the one guide. The shared headless converter lives in `packages/kpack-tools/` (`@maelstrom/kpack-tools`, shared with Maelstrom Core). A conversion
is done only when `npm run fg-conversion` (every field against the source),
`npm run pack-lists -- --module-gaps` (it plays: lists open, parcels hold, tables roll,
links open; the module's own gaps listed under `source`), and `npm run stage5b` all pass. A loss is fixed in the converter (`electron/importers/fgModule.cjs`),
never in the pack; packs already made are mended with `npm run repair-packs`.

## Engineering & release gates

- **Zero ruleset hardcoding:** Keep game-specific durations, mechanics, dice, and sheet fields in ruleset manifests (`shared/<id>/manifest.mjs`) or external `game.json` v2 packs (`shared/packgame/`), never hardcoded in core host/UI code.
- **Verify visually in the real GUI:** Headless tests alone are not enough for UI changes — test interactive workflows in Electron (on Windows, use the `desktop-launch:launch_gui` MCP tool for visible desktop launches) and inspect screenshots.
- **Verification commands:** `npm run build`, `npm run coverage`, `npm run stage5b`, `npm run docs:build && npm run docs:check`, and `npm run qualify` (115-gate release qualification).
- **Git hygiene:** Stage explicit file paths only (never `git add -A`) and push to both `origin` and `F:\workspace\mvtt-gui-dec11\source.git`. Do **not** edit files in `H:\data reader` or `H:\KPACK-Maker-Share` from Web sessions.

## Converting Foundry VTT content into a pack

[skills/foundry-to-kpack/SKILL.md](skills/foundry-to-kpack/SKILL.md) is the one guide. A conversion
is done only when `npm run foundry-conversion` (every document against the module's
packs, field by field) and `npm run pack-lists` both pass, and its play test passes.
A loss is fixed in the importer (`electron/importers/foundryModule.cjs`), never in
the pack; packs already made are mended with `npm run repair-foundry-packs`.

## Making a dice pack

[skills/dice-set/SKILL.md](skills/dice-set/SKILL.md) is the one guide (the app copies it into
Documents/Maelstrom VTT/Dice as DICE-SET-SKILL.md with its tool dice_pack.py). A dice
pack is one .kpack; `node scripts/check-dice-skill.mjs` keeps the skill true to the code.

## Browser support

Kraken's interface runs in two places: the GM's app (Electron, a current
Chromium) and each player's own browser. When building web UI, consult the
`modern-web-guidance` skill first (Google Chrome's
[Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance)).

**Browser Support:** Baseline Widely available features with no fallback.
Newly available features are allowed when feature-detected with graceful
degradation, and only with a custom fallback of 20 lines or fewer and no new
dependency. Screens only the GM sees (they run in Electron) may use any
feature the bundled Chromium has.

Text inputs that act on Enter check `event.nativeEvent.isComposing`, so
Chinese, Japanese and Korean input methods are not cut short.
