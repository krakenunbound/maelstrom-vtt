# Notes for coding agents

Kraken's own agent tools (the MCP server in the app) are described in
[AGENT.md](AGENT.md); the plan and the log of the work are in
[PLAN.md](PLAN.md).

## Guides for making content

Every kind of content (dice, dice towers, sounds, tokens and portraits, decals,
wallpapers, GM icons, maps, PDF, Fantasy Grounds and Foundry conversions, original
adventures, rulesets) has one guide in [skills/](skills/README.md). Follow it.

## Converting a PDF into a pack

[skills/pdf-to-kpack/SKILL.md](skills/pdf-to-kpack/SKILL.md) is the one guide. A conversion is
done only when `npm run kpack:verify` prints `DONE`; a game Maelstrom does not
play means stop and ask the user.

## Converting a Fantasy Grounds book into a pack

[skills/fg-to-kpack/SKILL.md](skills/fg-to-kpack/SKILL.md) is the one guide. A conversion
is done only when `npm run fg-conversion` (every field against the source) and
`npm run pack-lists -- --module-gaps` (it plays: lists open, parcels hold, tables roll,
links open; the module's own gaps listed under `source`) both pass. A loss is fixed in the converter (`electron/importers/fgModule.cjs`),
never in the pack; packs already made are mended with `npm run repair-packs`.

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
