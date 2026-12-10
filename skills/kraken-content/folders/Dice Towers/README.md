<!-- kraken-vtt guide: Kraken writes this file and keeps it up to date. Edit a copy, not this one. -->
# Dice towers

Pictures of dice towers for the table. The GM chooses how the tower looks,
and every seat sees that look. (This folder is still under `Maelstrom VTT`,
Maelstrom VTT's old name, until a later release moves it.)

To choose one, open **Settings > Dice Tower**, or right-click the tower on the
table and pick **Change its look…**. A tower picture shows only while the
tower stands on the table (**Settings > Dice Tower > Dice tower on the
table**); docked in the chat's dice tray, the tower is a small icon.

Maelstrom draws six towers of its own (Castle stone, Ironbound oak, Obsidian
runes, Frost spire, Clockwork brass, Bone ossuary) and ships seven tower
pictures (Kraken Lighthouse, Wizard Spire, Dwarven Forge, Haunted Belfry,
Elven Birch, Dragon Skull, Stone Lighthouse). Any picture you put here is
added to the list. A subfolder named for a game (`D&D 5E/`) files its towers
under that game.

## A tower picture

- **PNG (or WebP) with a transparent background.** The tower stands on the
  table, so anything around it must be see-through. Maelstrom also reads JPEG
  and GIF, up to 30 MB, but a JPEG has no transparency.
- **512 x 640 pixels** (4:5). On the table the tower is shown in a box 104 x
  130 pixels, the picture fitted inside it whole. Stand the tower upright in
  the middle, its base near the bottom, filling most of the height. Make it
  read at that small size.
- Name it as you want it listed: `Sea Witch Tower.png` shows as "Sea Witch
  Tower". A leading number only sets the order: `01 Sea Witch Tower.png`.

### Lit and unlit

A tower can have two pictures, one for off and one for on:

```text
Sea Witch Tower.png       off: dark
Sea Witch Tower lit.png   on: lit windows, a glowing door
```

The twin is named exactly `<same name> lit.<same extension>` (lower-case
`lit`). It must be the same size, with the tower in exactly the same place;
only the light changes. Maelstrom shows it while the tower is on, and while
dice are held over it, and fades between the two. A tower without a `lit`
twin glows instead, with small dice falling in front of it. A file whose name
ends in ` lit` is never listed as a tower of its own.

## For an AI agent making a tower

Follow the full guide, the dice-tower skill:
`skills/dice-tower/SKILL.md` in the Maelstrom VTT repository,
https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/dice-tower/SKILL.md

In short:

1. Generate the unlit tower on a plain background, then remove the
   background, so the PNG has real transparency. Fit it to 512 x 640.
2. For a lit twin, change only the lighting of the same picture (paint it,
   or an image-to-image pass at low strength), and put the unlit picture's
   transparency back on it, so the outline is identical.
3. Save both here: `<Name>.png` and `<Name> lit.png`.
4. Test with the Maelstrom MCP tool `kraken_tower`: `action: "list"` shows the
   looks and this folder (the lit twin is not listed), and `action: "style"`
   with the picture's `id` (`lib/<file name>`) puts it up. `action: "import"`
   with `path` copies a picture from anywhere into this folder **and puts it
   up**, so import a lit twin before its tower, not after.
