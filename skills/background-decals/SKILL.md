---
name: background-decals
description: Make a background decal for Maelstrom VTT (MVTT) - the emblem in the middle of the table, behind the windows - at the right size, with real transparency, a centred silhouette that reads at a glance, filed in the Background Decals folder (or a subfolder named for a game), and checked on the table with kraken_decal. Use when a user asks an agent for a decal, a table emblem, a crest or a logo for the MVTT table background.
---

# Background decals for Maelstrom VTT

Maelstrom VTT (MVTT, formerly Maelstrom VTT) is a virtual tabletop. The GM runs
it on their computer; players join in a browser. This guide was read from
MVTT's code (`electron/decals.cjs`, `src/ui/Settings.tsx`,
`src/desktop.css`).

## 1. What a decal is

- The picture in the middle of the table, in front of the desktop wallpaper
  and behind every window (an open map's window covers it). The GM chooses it in
  **Settings > Background Decal**; every seat sees the same one, and it is
  saved with the campaign.
- MVTT shows it at **full strength** (not faded), with a soft drop shadow.
- The GM's **Position** setting:
  - **In the middle** (the default): the picture at its own size, but never
    wider than 720 pixels or 62% of the window width, nor taller than 62% of
    the window height.
  - **Covering the table**: stretched to cover the whole table, cropped.
  - **As large as fits**: the whole picture, as large as the table allows.
- The id `kraken` is MVTT's own emblem; `""` is no decal.

## 2. What to make

- **PNG or WebP with real transparency** (an alpha channel). JPEG and GIF are
  read too, but have no proper transparency.
- **About 1024 x 1024 pixels** (square, or a little wider than tall). It is
  shown at up to 720 pixels, so 1024 stays sharp on high-density screens.
  At most 30 MB.
- **One centred emblem**: a crest, a seal, a sigil, a game's mark, a
  compass rose, a d20. Strong silhouette, clear edges, readable at a glance
  from across the room. Leave a small transparent margin around it.
- It sits on a dark wallpaper in most themes and on a lighter one in the
  light themes: give it its own edge (a dark outline or a bright rim), not
  a colour that relies on the background.
- **No text** unless the user asks for it; no small lettering.
- Tabletop RPG subjects, painted or engraved, not clip art.
- For **Covering the table**, make a full picture instead (a battle mat, a
  map, a scene) at least 2560 x 1440, opaque. It will be cropped at the
  edges.

## 3. Where it goes

- `Documents/Maelstrom VTT/Background Decals/` (Windows:
  `C:\Users\<you>\Documents\Maelstrom VTT\Background Decals`; Linux:
  `~/Documents/Maelstrom VTT/Background Decals`). The folder name says Kraken
  still; that is right.
- **Game subfolders:** a picture in a subfolder is in that game's set: it
  gets its own chip in the picker, and `kraken_decal` `search` finds it by
  the game's name. Only one subfolder level is read
  (`Background Decals/<game>/<file>`; deeper folders are ignored).
- Name the subfolder for the game (`D&D 5E`, `D&D 3.5E`, `AD&D 2E`,
  `Castles & Crusades`, `Traveller`, `Cairn`, `Fate Core`...). Case, spaces and
  signs do not matter, and a longer name still matches (`D&D 5e` and
  `Traveller 2e` go with `D&D 5E` and `Traveller` campaigns). In a campaign of
  that game, its set is listed first.
- **The file name is the label:** `_` and `-` become spaces and a leading
  number only sets the order (`01 Storm Crest.webp` is listed as
  "Storm Crest", first).
- MVTT reads the folder again every 15 seconds, or at once on **Folders >
  Refresh**.
- **Browse…** in the picker, or `kraken_decal` `action: "import"`, copies a
  picture from anywhere into the top of this folder (the same picture twice
  is kept once).

## 4. Procedure

1. Generate the emblem on a plain, flat background, square, centred, no
   text.
2. Remove the background so it is truly transparent. Check the alpha: the
   corners must be fully transparent, the emblem's edge clean (no halo of
   the old background).
3. Trim to the emblem plus a small margin, then fit it in 1024 x 1024.
4. Save as WebP (with alpha) or PNG, named as it should be listed.
5. Copy it into `Background Decals/` or `Background Decals/<game>/`.
6. Test it (section 5).

## 5. Testing with kraken tools

A campaign must be hosted (`kraken_status` says). These steps come from the
tool's description.

1. `kraken_decal` `{ "kind": "decal", "action": "list", "search": "Storm" }`
   finds it and gives its `id` (`lib/Storm Crest.webp`, or
   `lib/D&D 5E/Storm Crest.webp` in a subfolder).
2. `kraken_decal` `{ "action": "set", "id": "<id>" }` puts it up for every
   seat. Or `{ "action": "import", "path": "<full path>" }` copies a
   picture in and puts it up in one step.
3. Close any open map, then `kraken_ui_screenshot`. Look: is it centred,
   crisp, readable over the wallpaper, free of a halo?
4. Try it on a light theme and a dark one (**Settings > Themes**) and look
   again.
5. `kraken_decal` `{ "action": "view" }` says what is up. Put back what was
   there before, if you changed a real campaign only to test.

## 6. Example

```text
Documents/Maelstrom VTT/Background Decals/
├── 01 Storm Crest.webp          1024 x 1024, transparent, listed first
├── Iron Compass.webp
└── Castles & Crusades/
    └── Castle Keep Seal.webp    listed first in a Castles & Crusades campaign
```

## Checklist

- [ ] PNG or WebP, real alpha, transparent corners, no halo.
- [ ] About 1024 px, under 30 MB, one centred emblem with a margin.
- [ ] Reads on dark and light wallpapers; no text unless asked.
- [ ] In `Background Decals/` or one subfolder named exactly as the game.
- [ ] File name is the label (a leading number only orders).
- [ ] Listed and shown with `kraken_decal`; looked at in a screenshot.
