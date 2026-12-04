# kraken-map-studio

A skill for AI agents: make battle maps in Maelstrom VTT's own map maker,
Map Studio, with its `kraken_map_studio` tool and its art packs, instead of
drawing maps by hand; and make any map picture playable (a Universal VTT
file, a Foundry bundle, a Fantasy Grounds map, a picture from a PDF) with
the grid, walls, doors, windows, lights, regions, NPCs, pins and sounds.

- `SKILL.md`: the skill (how Map Studio is organised, the workflow from plan
  to save, bringing in maps from other VTTs and pictures, NPCs and
  encounters, pins on maps, sounds on maps, the player's-seat play test, the
  art by theme, style recipes, quality rules, and what the code does not do
  yet).
- `missing-assets.md`: art the shipped packs lack for the games Maelstrom
  ships, with a prompt for each in the packs' style, to make later.

The tool is in `electron/studio/agentTools.cjs` (the app side) and
`studio/web/agent.js` (the editor side); the table's map tools are in
`electron/agent/tools.cjs`. `npm run studio-tools` checks every
`kraken_map_studio` action in the real app, and
`scripts/studio-map-cinder-barrow.mjs` is a whole map built with it.

To use it with Claude Code, copy this folder to `~/.claude/skills/` (or a
project's `.claude/skills/`).
