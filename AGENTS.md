# Notes for coding agents

**Start every new session by reading [docs/HANDOFF.md](docs/HANDOFF.md)** — it is the single up-to-date map of Maelstrom VTT, its website/Cloud Relay, GitHub/Wiki/Discord, shared converter (`@maelstrom/kpack-tools`), Rust Core sister repo, and the KPACK Maker companion app.

Maelstrom VTT's MCP tool contract is in [AGENT.md](AGENT.md) and coding guidelines are in [CLAUDE.md](CLAUDE.md).
Every kind of content has one guide in [skills/](skills/README.md): dice, dice towers, sounds,
art, decals, wallpapers, GM icons, maps, conversions (PDF, Fantasy Grounds, Foundry VTT),
original adventures, migration, and rulesets.

## Converting a PDF into a .kpack

Read [skills/pdf-to-kpack/SKILL.md](skills/pdf-to-kpack/SKILL.md) from disk before starting or resuming.
It is the sole procedure, including how to handle a game that Maelstrom does not yet list.

## Making a dice pack

Use the skill [skills/dice-set/SKILL.md](skills/dice-set/SKILL.md). It is the only procedure for it. A dice pack is
one `.kpack` file, made and checked by the skill's `dice_pack.py`.

## Converting a Fantasy Grounds or Foundry VTT book

Use [skills/fg-to-kpack/SKILL.md](skills/fg-to-kpack/SKILL.md) or
[skills/foundry-to-kpack/SKILL.md](skills/foundry-to-kpack/SKILL.md). Conversions run through the shared headless
engine (`packages/kpack-tools/`, `@maelstrom/kpack-tools`). A Fantasy Grounds conversion is done only
when `npm run fg-conversion`, `npm run pack-lists -- --module-gaps`, and `npm run stage5b` pass; a loss is fixed
in the converter (`electron/importers/fgModule.cjs`), never in the pack.

## Key verification & docs commands

- `npm run build` — TypeScript check + Vite production bundle.
- `npm run coverage` — Enforces 100% table/tracker/Map Studio action ↔ MCP tool parity + manifest checks.
- `npm run stage5b` — Shared KPACK v3 / `game.json` v2 conformance & standalone `@maelstrom/kpack-tools` ZIP tests.
- `npm run docs:build && npm run docs:check` — Rebuilds and validates both built-in documentation `.kpack` books, the Creator Guide, and the wiki output.
- `npm run qualify` — Full 115-gate, 10-pillar Release Qualification suite (`docs/release-qualification/latest/report.html`).
- Always push commits to **both** `origin` (`github.com/krakenunbound/maelstrom-vtt`) and `F:\workspace\mvtt-gui-dec11\source.git`, and never use `git add -A`.
