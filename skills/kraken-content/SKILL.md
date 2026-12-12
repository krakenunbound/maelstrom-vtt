---
name: kraken-content
description: The map of everything a GM or an AI agent can make for Maelstrom VTT (MVTT, formerly Maelstrom VTT) - dice, dice towers, sounds, tokens, portraits, art packs, background decals, wallpapers, GM icons, maps, books and adventures from PDFs, Fantasy Grounds or Foundry, rulesets - with the folder each goes in and the skill that teaches it. Use first when a user asks an agent to make or add any content for MVTT, or asks where something goes; then follow the skill it points to.
---
<!-- kraken-vtt guide: Kraken writes this file and keeps it up to date. Edit a copy, not this one. -->

# Making things for Maelstrom VTT

Maelstrom VTT (MVTT) is a virtual tabletop. The GM runs it on their
computer; players join in a browser. It was called Maelstrom VTT, and some
names still say Kraken: the GM's folder, MVTT's data folder (`kraken-vtt`)
and the agent tools (`kraken_*`).

Everything a GM adds lives in one folder, a subfolder for each kind:

- Windows: `C:\Users\<you>\Documents\Maelstrom VTT`
- Linux: `~/Documents/Maelstrom VTT`

Each subfolder has a `README.md` that says what goes in it. MVTT copies
this guide into that folder as `AGENTS.md`.

## Every kind of content, its folder and its skill

Each skill is a file in MVTT's source,
`https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/<skill>/SKILL.md`.
**Read the skill before making the thing.** Only the dice skill is also
copied onto the GM's computer (`Dice/DICE-SET-SKILL.md`).

| Content | Folder in `Documents/Maelstrom VTT` | Skill |
|---|---|---|
| Dice packs (`.kpack`): dice sets for every seat | `Dice` | [`dice-set`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/dice-set/SKILL.md) |
| Dice tower pictures (and their lit twins) | `Dice Towers` | [`dice-tower`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/dice-tower/SKILL.md) |
| Sound packs (`.kpack`): effects, ambience, music | `Sound Packs` | [`sound-pack`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/sound-pack/SKILL.md) |
| Tokens and portraits for every campaign | `Tokens` (with `Tokens/Party`), `Portraits` | [`art-pack`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/art-pack/SKILL.md) |
| Tokens and portraits for one campaign | `Campaigns/<campaign>/Assets` (the Assets window, This campaign) | [`art-pack`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/art-pack/SKILL.md) |
| Art packs (`.kpack`): character pairs by Race and class, creature art | `Art Packs` | [`art-pack`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/art-pack/SKILL.md) |
| Map-making art for Map Studio (`.mod`): floors, walls, doors, props | A folder added in Settings > Map Studio art | [`art-pack`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/art-pack/SKILL.md) |
| Background decals: the emblem on the table | `Background Decals` | [`background-decals`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/background-decals/SKILL.md) |
| Desktop wallpapers: the picture behind the table | `Wallpapers` | [`wallpapers`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/wallpapers/SKILL.md) |
| GM icons: the GM's picture in chat | `GM Icons` | [`gm-icons`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/gm-icons/SKILL.md) |
| Battle maps, made in Map Studio | Saved into the campaign (`Campaigns/<campaign>/Maps`) | [`kraken-map-studio`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/kraken-map-studio/SKILL.md) |
| A book or adventure from a PDF (`.kpack`) | `Packs/<game>` | [`pdf-to-kpack`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/pdf-to-kpack/SKILL.md) |
| A book from a Fantasy Grounds module (`.kpack`) | `Packs/<game>` | [`fg-to-kpack`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/fg-to-kpack/SKILL.md) |
| A book or map set from a Foundry VTT module (`.kpack`) | `Packs/<game>` | [`foundry-to-kpack`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/foundry-to-kpack/SKILL.md) |
| A new game's rules (a ruleset) | `Packs/<game>` (one core `game.json` for the sheet, dice and optional wizard) | [`ruleset`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/ruleset/SKILL.md) |
| A new adventure, written for MVTT (`.kpack`) | `Packs/<game>` | [`adventure-authoring`](https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/adventure-authoring/SKILL.md) |

Books made from a publisher's PDF or module are the GM's own: they stay on
the GM's computer and are never shared or committed.

## Rules for every picture

- Tabletop RPG art: hex grids, battle mats, maps, star charts, painted
  creatures and heroes. Not stock textures or clip art.
- No text in pictures, unless the user asks for it.
- Real transparency (an alpha channel) where a guide asks for a
  transparent background. A painted checkerboard is not transparency.
- Name files as they should be listed. A leading number only sets the
  order (`01 Storm Crest.webp` is listed as "Storm Crest").
- Make things in a scratch folder first; copy them into the GM's folder
  when they are done.
- Only share what you have the right to share.

## Checking your work with MVTT's tools

When MVTT is running, its MCP server (`kraken`) has tools for each kind.
Most need a hosted campaign (`kraken_status` says).

- `kraken_folders`: `list` shows every folder and how many files it holds;
  `refresh` reads them all again while the table stays up. Run it after
  copying files in.
- `kraken_dice_packs` (`check`, `list`, `folder`), `kraken_dice_settings`,
  `kraken_roll`: dice (see `dice-set`).
- `kraken_tower` (`list`, `style`, `import`): the dice tower's look.
- `kraken_decal` with `kind` `decal`, `wallpaper` or `gmicon` (`view`,
  `list`, `set`, `import`; `fit` for a wallpaper).
- `kraken_art` (`kind`, `search`): the portraits and tokens the pickers
  show, with their ids. `kraken_art_packs`: MVTT's four art packs.
  `kraken_campaign_assets` (`list`, `add`): This campaign's tokens and
  portraits.
- `kraken_token_place` and `kraken_token_update` (`art`, `randomArt`): a
  token with a picture on the map.
- `kraken_sound_packs`, `kraken_sound_pack_maker`: sounds (see
  `sound-pack`).
- `kraken_studio` (`settings`: Map Studio's art folders) and
  `kraken_map_studio` (see `kraken-map-studio`).
- `kraken_packs`: books as packs.
- `kraken_ui_screenshot`: what the GM sees. Always look at the result on
  the table.

Picture folders are read again every 15 to 30 seconds by themselves, and
at once on `kraken_folders` `refresh` (or **Folders > Refresh** in MVTT).
