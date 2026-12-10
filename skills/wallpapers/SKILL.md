---
name: wallpapers
description: Make a desktop wallpaper for Maelstrom VTT (MVTT) - the picture behind the table and every window - as seamless tabletop RPG art (hex grids, battle mats, dungeon and world maps, star charts, deck plating) that tiles without seams, sized for how MVTT draws it, dark and quiet so windows and text read over it in light and dark themes, and checked with kraken_decal. Use when a user asks an agent for a wallpaper, a desktop background, a table background or a tile for MVTT.
---

# Desktop wallpapers for Maelstrom VTT

Maelstrom VTT (MVTT, formerly Maelstrom VTT) is a virtual tabletop. The GM runs
it on their computer; players join in a browser. This guide was read from
MVTT's code (`electron/decals.cjs`, `src/ui/Desktop.tsx`
`useWallpaperStyle`, `src/ui/Settings.tsx`).

## 1. How MVTT shows a wallpaper

The wallpaper fills the desktop behind the table, the decal and every
window. The GM chooses it in **Settings > Desktop Wallpaper**; every seat
sees it, and it is saved with the campaign. The picker's **Position** says
how it meets the screen:

| Position | What MVTT does |
|---|---|
| **Tile** (default) | A picture **1500 pixels wide or more** repeats at **its own size**. A smaller picture is squeezed into **384 x 384** tiles (a picture that is not square is distorted). |
| Fill | Covers the screen once, cropped. |
| Fit | The whole picture once, as large as fits. |
| Stretch | Stretched to the screen's shape. |
| Center | Once, at its own size, in the middle. |

- MVTT lays a dark veil over it so the table reads: 20% for a big tiled
  picture and for every other position, 42% for a small tile. The colour
  under it is near-black (`#06080a`).
- A player who chose their own theme sees that theme's wallpaper instead of
  the GM's. Everyone else sees the GM's, in light themes too.
- "Tiled at its own size" means one picture pixel is one screen pixel at
  100% display scale. A grid drawn into the picture keeps that size on
  screen.

## 2. What to make

- **Tabletop RPG art, not stock textures:** a hex grid on black or slate, a
  battle mat with a square grid, a dungeon map, an old world map, a star
  chart, starship deck plating. MVTT ships sets like these (**Tabletop** and
  **Sci-Fi**) and one per game.
- **Seamless:** the left edge continues into the right edge, the top into the
  bottom (section 4).
- **Size:** **2048 x 2048** (square) is the standard; MVTT's own big
  wallpapers are 2048 wide. Anything 1500 wide or more is shown at its own
  size. A small tile (MVTT's per-game ones are 768 x 768) must be square, as
  it is shown at 384 x 384.
- **WebP** (or PNG or JPEG). No transparency needed. At most 30 MB; keep it
  well under 1 MB if you can, since every player downloads it.
- **Dark and quiet:** average brightness below about 30% (MVTT's big ones
  are 5% to 20%). Low contrast, no bright spots, no single object that
  repeats like a stamp, no text. Windows, maps and chat sit on top of it,
  in dark themes and in light ones.
- **Grids:** draw the grid so it repeats exactly at the picture's edges (a
  hex grid repeats every two rows: the height must be a whole number of
  those). Thin, low-contrast lines.

## 3. Where it goes

- `Documents/Maelstrom VTT/Wallpapers/` (Windows:
  `C:\Users\<you>\Documents\Maelstrom VTT\Wallpapers`; Linux:
  `~/Documents/Maelstrom VTT/Wallpapers`). The folder still says Kraken; that
  is right.
- A subfolder (one level) makes a set with its own chip in the picker.
  Named for a game (`D&D 5E`, `Castles & Crusades`, `Traveller`...; case,
  spaces and signs do not matter, and `Traveller 2e` still matches
  `Traveller`), its set is listed first in a campaign of that game.
- **The file name is the label:** `_` and `-` become spaces, a leading
  number only orders (`02 Hex Grid - Moss.webp` is "Hex Grid Moss").
- MVTT reads the folder again every 15 seconds, or at once on **Folders >
  Refresh**. **Browse…** in the picker, or `kraken_decal` `action:
  "import"`, copies a picture from anywhere into this folder.

## 4. Making it seamless, and checking the seams

1. Generate the texture with no text, flat, top-down, for example *"seamless
   tileable texture, flat top-down, dark slate battle mat, faint chalk
   marks"*. Use the model's tiling option if it has one. Ask for clear detail;
   it is darkened afterwards.
2. Make it seamless. The offset method: shift the picture by half its width
   and half its height (wrapping around), so the old edges meet in the
   middle as a cross; paint or blend that cross away; shift back. In the
   MVTT repository, two scripts do this:
   - `node scripts/make-tileable.mjs <in> <out> --size 2048 --dark 0.2 --check`
     blends the picture with itself shifted by half, both ways, darkens it to
     the target brightness, and writes a 2 x 2 check picture beside it
     (`<out>.check.png`).
   - `node scripts/make-grid-wallpaper.mjs <in> <out.webp> --grid hex --cells 16 --width 2048 --check`
     does the same and draws a hex or square grid that repeats exactly at
     the edges (`--grid hex|square|none`, `--tint r,g,b`, `--line r,g,b,a`).
3. **Check the seams:** put four copies in a 2 x 2 grid (the `--check`
   picture) and look at the middle cross and the middle of each edge. Any
   line, step in colour, or cut-off shape is a seam: fix it and check again.
   Also look for a feature that repeats so often it forms a pattern.
4. **Check the brightness:** the average over all pixels should be below
   about 0.3 on a 0 to 1 scale. Darken if not.
5. Save as WebP and copy it into `Wallpapers/`.

## 5. Testing with kraken tools

A campaign must be hosted (`kraken_status` says). These steps come from the
tool's description.

1. `kraken_decal` `{ "kind": "wallpaper", "action": "list", "search": "Moss" }`
   gives its `id` (`lib/02 Hex Grid - Moss.webp`).
2. `kraken_decal` `{ "kind": "wallpaper", "action": "set", "id": "<id>", "fit": "tile" }`
   puts it up for every seat. `action: "import"` with `path` copies and
   puts it up in one step.
3. `kraken_ui_screenshot`, full screen if you can (2560 x 1440 shows the
   repeat best). Look for seams, a visible repeat, and whether the chat,
   windows and sidebar still read over it.
4. Switch to a light theme and a dark theme (**Settings > Themes**) and look
   again.
5. `kraken_decal` `{ "kind": "wallpaper", "action": "view" }` says what is
   up. Put back what was there, if you changed a real campaign only to test.

## 6. Example

```text
Documents/Maelstrom VTT/Wallpapers/
├── 01 Battle Mat - Charcoal.webp   2048 x 2048, square grid, mean brightness 0.10
├── 02 Hex Grid - Moss.webp         2048 x 2040, hex grid repeating exactly
└── Traveller/
    └── Jump Space Chart.webp       2048 x 2048, listed first in a Traveller campaign
```

## Checklist

- [ ] Tabletop RPG art (grid, mat, map, chart, plating), no text.
- [ ] Seamless both ways; the 2 x 2 check shows no seam and no stamp.
- [ ] 2048 x 2048 (or at least 1500 wide); a small tile is square.
- [ ] Average brightness under about 0.3; low contrast; under 30 MB.
- [ ] A grid repeats exactly at the edges.
- [ ] In `Wallpapers/` or one subfolder named exactly as the game.
- [ ] Set with `kraken_decal`, looked at full screen in a light and a dark
      theme.
