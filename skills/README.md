# Guides for making Maelstrom VTT content

Each folder here is one guide (a `SKILL.md`), written so an AI agent can follow it step
by step, and readable by a GM. Each says what to make, the exact format and folder
Maelstrom VTT (MVTT) reads, how to check it, and when it is done.

The GM's own content lives in `Documents/Maelstrom VTT` (the folder keeps the old name for
now), one subfolder per kind. The agent tools are still named `kraken_*`.

| I want to... | Guide | Where it goes |
|---|---|---|
| Migrate an entire FG / Foundry / Roll20 / PDF library | [migrate-library](migrate-library/SKILL.md) | `Campaigns` & `Packs` |
| Migrate a live FG campaign, Foundry world, or Roll20 export | [campaign-migration](campaign-migration/SKILL.md) | `Campaigns` |
| Know what can be made and where it goes | [kraken-content](kraken-content/SKILL.md) | `Documents/Maelstrom VTT` |
| Make a dice pack to share | [dice-set](dice-set/SKILL.md) | `Dice` (one `.kpack`) |
| Make a dice tower picture | [dice-tower](dice-tower/SKILL.md) | `Dice Towers` |
| Make a sound pack (effects, ambience, music) | [sound-pack](sound-pack/SKILL.md) | `Sound Packs` (one `.kpack`) |
| Make tokens, portraits, map-making art, art packs | [art-pack](art-pack/SKILL.md) | `Tokens`, `Portraits`, `Art Packs` |
| Make a background decal | [background-decals](background-decals/SKILL.md) | `Background Decals` |
| Make a wallpaper (tiled or not) | [wallpapers](wallpapers/SKILL.md) | `Wallpapers` |
| Make a GM icon | [gm-icons](gm-icons/SKILL.md) | `GM Icons` |
| Make or fix a battle map; make an imported map playable | [kraken-map-studio](kraken-map-studio/SKILL.md) | the campaign, or a book's maps |
| Convert a PDF into a module | [pdf-to-kpack](pdf-to-kpack/SKILL.md) | `Packs` |
| Convert a Fantasy Grounds module or book the GM owns | [fg-to-kpack](fg-to-kpack/SKILL.md) | `Packs` |
| Convert Foundry VTT content the GM owns | [foundry-to-kpack](foundry-to-kpack/SKILL.md) | `Packs` |
| Write an original adventure for MVTT | [adventure-authoring](adventure-authoring/SKILL.md) | `Packs` |
| Adapt a game's rules to MVTT | [ruleset](ruleset/SKILL.md) | One core pack with `game.json`. See [dice, manual creation and the wizard](../docs/wiki/pack-dice-and-characters.md). |
| Be the GM's assistant at the table | [kraken-dm-assistant](kraken-dm-assistant/SKILL.md) | (the in-app DM Assistant reads it) |

Rules for every guide:

- A conversion is done only when its gate passes: `npm run kpack:verify` prints `DONE`
  for a PDF; `npm run fg-conversion` and `npm run pack-lists -- --module-gaps` both pass for Fantasy
  Grounds. A loss is fixed in the converter, never in the pack.
- Packs made from books the GM bought are the GM's own: never committed, never shared.
- Share only what you may share: your own work, open licences (CC0, CC-BY with credits,
  open game licences) or generated art and sound whose terms allow it.

More references: [docs/kpack-format.md](../docs/kpack-format.md) (the pack format),
[docs/adapting-content.md](../docs/adapting-content.md) (the overview),
[AGENT.md](../AGENT.md) (MVTT's agent tools).
