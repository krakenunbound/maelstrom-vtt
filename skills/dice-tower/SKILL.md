---
name: dice-tower
description: "Make a dice tower picture for Maelstrom VTT (the tower that stands on the table and takes hidden rolls), with an optional lit twin, put it in the Dice Towers folder and test it with kraken_tower. Use whenever a user asks an agent for a new dice tower look."
---

<!-- kraken-vtt guide: the Maelstrom VTT repository's guide to dice tower pictures (skills/dice-tower/SKILL.md). Edit a copy. -->

# Making a dice tower for Maelstrom VTT

You are an AI agent. A user wants a new look for the dice tower. This guide
says what Maelstrom VTT (MVTT) does with a tower picture, how to make one (and
its lit twin), where it goes, and how to test it. If anything else says
differently about tower pictures, this file wins; the code it follows is
`electron/backend.cjs` (`towers()`), `electron/decals.cjs`,
`src/ui/TowerArt.tsx`, `src/ui/ChatDock.tsx` (`ExternalTower`) and
`src/desktop.css` (`.tower-art`).

Contents: For the GM · 1 What the tower is · 2 Done means · 3 How MVTT shows
a tower picture · 4 The picture · 5 The lit twin · 6 Naming and the folder ·
7 The steps · 8 Testing with kraken_tower · 9 Sharing · 10 Checklist ·
11 An example

## For the GM: what to tell your agent

Give your agent this file and say what you want. For example:

- *"Follow skills/dice-tower/SKILL.md and make me a dice tower: a sea witch's
  tower of driftwood and shells, with a lit twin."*
- *"Follow the dice-tower skill: a dwarven forge tower in my campaign's
  colours, iron and ember red. Put it up on my table."*

You get one or two PNG files in your Dice Towers folder
(`Documents/Maelstrom VTT/Dice Towers`; the folder keeps Maelstrom VTT's old name
until a later release moves it). Choose the look in **Settings > Dice Tower**,
or right-click the tower on the table and pick **Change its look…**.

## 1. What the tower is

The dice tower takes hidden rolls. A roll dropped in it is shown to the GM
only (the player who rolled sees only what went in), unless the GM ticks
**Players see their own tower rolls** (**Settings > Dice Tower**; the table
option `towerReveal`), which shows each player their own result. The rest of
the table never sees a tower roll.

The tower has two places, the GM's choice for every seat (**Settings > Dice
Tower > Dice tower on the table**, the table option `towerExternal`; each
person may override it for their own screen in their settings, **Dice tower
(this screen)**):

- **Docked in the chat's dice tray** (the default): a small tower icon. No
  picture shows there.
- **On the table**: the tower stands apart from the chat, on every seat's
  screen, and each person drags it where they like (right-click: lock it, place
  it at x, y). **Only here is the tower picture shown.** It is part of the
  page, not a separate window.

The tower's look is the GM's choice for every seat (the table option
`towerStyle`, saved with the campaign). It is one of:

- MVTT's six drawn looks, ids `stone`, `oak`, `obsidian`, `frost`, `brass`,
  `bone` (no file);
- a picture shipped with MVTT, ids `kraken/<file>`: Kraken Lighthouse (with a
  lit twin), Wizard Spire, Dwarven Forge, Haunted Belfry, Elven Birch, Dragon
  Skull, Stone Lighthouse (with a lit twin);
- a picture in the GM's Dice Towers folder, ids `lib/<file>`: **what you
  make**.

A full tabletop theme (**Settings**, the theme list) also sets the tower's
look; the GM can change it afterwards.

## 2. Done means

1. The tower PNG is in the Dice Towers folder, with a transparent background,
   512 x 640 pixels (or the same 4:5 shape), named as it should be listed.
2. If it has a lit twin: `<same name> lit.png`, the same size, the tower in
   exactly the same place.
3. You looked at both pictures yourself, small (about 104 x 130 pixels) and
   on a dark and a light background, and the tower reads at that size.
4. If MVTT's MCP tools are there: `kraken_tower` `list` shows the tower (and
   not the lit twin), `style` puts it up, and `on` and `off` work (section 8).
5. You handed over: the files' paths, the id, and how to choose it.

## 3. How MVTT shows a tower picture

These are the numbers the code uses.

- **The box.** On the table, the tower is a box **104 x 130 CSS pixels**
  (4:5). The picture is fitted inside it whole (`object-fit: contain`),
  centred. A 4:5 picture fills the box; a square one leaves empty bands above
  and below; a wide one is shrunk. On a high-density screen 104 CSS pixels are
  200 or more real pixels, so 512 pixels wide is plenty.
- **Off.** The picture is dimmed and greyed (saturation 0.4, brightness
  0.72).
- **On, or while dice are held over it.** Without a lit twin: the picture
  gets a warm amber glow around its outline, and three small dice tumble down
  **in front of it**, starting about 40 to 45 % from the left and 38 % from
  the top, and fading out about 80 % down. While dice are held over it the
  glow is stronger, the dice fall twice as fast and the tower sways a little.
  With a lit twin: no small dice are drawn; the lit picture fades in over the
  unlit one (0.35 s) and pulses gently; held dice make it pulse faster and
  glow.
- **Rolls dropped in.** When a player drops dice in the tower and will not see
  the result, their 3D dice arc from the tray to the **centre of the tower's
  box**, shrink and vanish there (about 0.9 s). Nobody sees them land or come
  out. There is no exit point to draw: the tower takes the dice in at its
  middle.
- **Reduced motion.** With reduced motion on, the falling dice and the
  pulsing stop; without a lit twin, one small die rests still near the
  bottom.

So the tower's own art decides how it reads: a clear silhouette, a door or
opening low in the middle (where the eye expects the dice to go), and the
middle column (40 to 46 % across, 38 to 80 % down) not cluttered, since the
small dice fall there when there is no lit twin.

## 4. The picture

- **Format: PNG with a real alpha channel** (WebP with alpha also works). MVTT
  reads `.png`, `.webp`, `.jpg`, `.jpeg` and `.gif`, up to **30 MB**; a JPEG
  has no transparency, so it stands in a box of its own background: do not
  use one. An animated GIF plays, but its edges are hard (no soft alpha).
- **Size: 512 x 640 pixels** (4:5, the box's shape; MVTT's own towers are
  512 x 640). 1024 x 1280 is fine too. Keep it under about 500 KB: every
  player's browser downloads it.
- **Transparent around the tower.** Only the tower (and its base, if any) is
  opaque. No ground plane, sky, frame, shadow box or text.
- **Placement.** The tower stands upright, centred, its base near the bottom
  edge and its top near the top edge, filling most of the height (MVTT's own
  leave about 8 pixels top and bottom at 640 tall).
- **Read it small.** It is shown 104 pixels wide. Strong silhouette, big
  shapes, a lit window or door that shows. Fine detail disappears.
- **Light.** Front or three-quarter view, soft light from the upper left, no
  baked strong shadow on the ground. The off state is made by MVTT dimming the
  picture, so draw the tower in its daytime colours.
- **Works on any table.** Check it on dark and light backgrounds: no dark
  fringe left from background removal, no white halo.
- **Your own art.** Never another product's tower art or a copyrighted
  picture. Tasteful generated art is fine.

A prompt that works (adapt the subject): *"a fantasy dice tower shaped like a
sea witch's driftwood tower, three-quarter view, whole tower in frame,
centred, standing upright, an arched door at the bottom, clear silhouette,
soft light, plain flat grey background, no text"*. Then remove the
background so the PNG has real transparency, and crop or pad it to 4:5.

## 5. The lit twin

A tower may have a second picture shown while it is on: the same tower with
its windows and door lit.

- **Name**: the unlit file's name, a space, lower-case `lit`, the **same
  extension**: `Sea Witch Tower.png` and `Sea Witch Tower lit.png`. MVTT finds
  the twin by turning `<name>.<ext>` into `<name> lit.<ext>`. `Lit` with a
  capital, `-lit`, `_lit`, or a `.webp` twin of a `.png` tower is not found.
- **Any file whose name ends in ` lit`** (any case) is hidden from the list of
  looks, so never name a tower itself `... Lit.png`.
- **Same size, same place**: the tower must line up exactly. Only the light
  changes: glowing windows and door, a warm rim, embers, runes. MVTT fades one
  into the other, so any shift shows as a jump.
- **How to make it**: start from the finished unlit PNG. Paint the light in,
  or run an image-to-image pass at low strength that changes only the light,
  then put the unlit picture's alpha channel back on it (so the outline is
  identical). Compare the two with a difference: only the lit parts may
  differ.
- **Without a twin** the tower still works: it glows amber and small dice fall
  in front of it (section 3).

## 6. Naming and the folder

- **The folder**: `Documents/Maelstrom VTT/Dice Towers` (`KRAKEN_HOME/Dice Towers`
  when that is set). The folder name stays `Maelstrom VTT` for now. MVTT makes it,
  with a README, the first time it runs.
- **The listed name** is the file name without its extension, with `_` and `-`
  turned into spaces and a leading number and space removed:
  `03 Sea_Witch-Tower.png` is listed as "Sea Witch Tower". The leading number
  only sets the order.
- **The id** is `lib/<file name>`, for example `lib/03 Sea Witch Tower.png`
  (used by `kraken_tower` `style` and saved as the table's `towerStyle`; up to
  400 characters).
- **For one game**: a subfolder named for the game (`Dice Towers/D&D 5E/`)
  files the tower under that game in the picker; its id is
  `lib/D&D 5E/<file name>`. The lit twin goes beside it in the same subfolder.
- **Reading the folder**: MVTT reads it again at most every 15 seconds; the
  **Refresh** in the GM's Folders window reads it at once.
- **Renaming** a tower after the GM chose it breaks the choice (the table
  keeps the old id and the tower shows empty): choose it again.

## 7. The steps

1. **Settle the idea** with the user in one line (the tower's subject and
   colours; a lit twin or not). If they said "just make it", choose and say
   what you chose.
2. **Make the unlit tower** (section 4): generate or draw it, remove the
   background, fit it to 512 x 640 with the tower centred and standing on the
   bottom.
3. **Make the lit twin**, if wanted (section 5).
4. **Look at it**: make a small sheet with the picture at 104 x 130 on a dark
   and on a light background (and the lit twin beside it), and look at that
   sheet yourself. Fix halos, a weak silhouette, clutter in the middle column.
5. **Put both files in the Dice Towers folder** under their final names
   (section 6). Copy them in; or `kraken_tower` `import` (section 8).
6. **Test** with `kraken_tower` (section 8), if MVTT is running.
7. **Hand over**: the paths, the id, a sentence on the look, and how to choose
   it (**Settings > Dice Tower**, or the tower's right-click **Change its
   look…**; the picture shows only with **Dice tower on the table** ticked).

## 8. Testing with kraken_tower

These need MVTT running with a table hosted, and its MCP tools.

1. `kraken_tower` `{ "action": "list" }`: the current `style`, the six `drawn`
   looks, the `pictures` (MVTT's and the folder's, each with `id`, `name`,
   `group`) and the `folder`. Your tower is there, with group
   `Maelstrom assets`; its lit twin is **not** listed. If it is missing, wait
   15 seconds and list again.
2. `kraken_tower` `{ "action": "style", "id": "lib/Sea Witch Tower.png" }`:
   puts it up for every seat. An id that is not a drawn look or a known picture
   is refused.
3. Stand it on the table: `kraken_table_options` `{ "towerExternal": true }`.
4. `kraken_tower` `{ "action": "on" }`, then `{ "action": "off" }`: as a click
   on the tower. `{ "action": "view" }` returns its place (`x`, `y`), `locked`
   and `on`. `place` (`x`, `y`), `lock`, `unlock` move it on the GM's screen.
   These work only while the tower stands on the table; docked, there is
   nothing for them to act on.
5. Look: `kraken_ui_screenshot` with the tower off and on. Off: dimmed. On:
   the lit twin shows (or the amber glow and small dice).
6. Put the table back as the GM had it (`towerExternal`, and the old `style`
   from step 1) unless they asked for the change.

**`import` sets the style to what it imports.** `kraken_tower`
`{ "action": "import", "path": "<full path to the PNG>" }` copies the file
into the folder (keeping its name; the same picture twice is kept once; a
different picture with a taken name gets ` (2)`) and puts it up. A picture
named `<name> lit.png` is a lit twin: `import` puts it beside its picture under
that same name (replacing an older twin) and leaves the look as it is. Import
the tower first, then its twin. If the tower was renamed with ` (2)`, the
answer's `note` says what to name the twin; check the names `import` returns.

## 9. Sharing

A tower is one PNG (two with its lit twin). Send the file or files; the other
GM drops them in their own Dice Towers folder, keeping the names, and chooses
the look. Their players need nothing: the GM's computer sends every seat the
picture.

## 10. Checklist

- [ ] PNG (or WebP) with real transparency; nothing opaque but the tower.
- [ ] 512 x 640 (4:5); tower centred, upright, base near the bottom, filling
      the height.
- [ ] Reads at 104 x 130 on dark and light backgrounds; no halo or fringe.
- [ ] Middle column (40 to 46 % across, 38 to 80 % down) not cluttered;
      a door or opening low in the middle.
- [ ] No text, no logos, no other product's art.
- [ ] Under about 500 KB.
- [ ] Lit twin (if any): `<same name> lit.<same extension>`, lower-case `lit`,
      same size, same outline, only the light changed.
- [ ] The tower's own name does not end in ` lit`.
- [ ] Both files in `Documents/Maelstrom VTT/Dice Towers` (or a game's subfolder).
- [ ] If MVTT is running: `list` shows it (not its twin), `style` puts it up,
      `on`/`off` and a screenshot look right; the GM's settings put back.
- [ ] Handed over: paths, id, how to choose it, that it shows only on the
      table.

## 11. An example

The user asks for "a sea witch's tower, lit at night".

1. Plan: "Sea Witch Tower: driftwood and shells, green lantern light; with a
   lit twin."
2. Generate it on flat grey, remove the background, fit to 512 x 640:
   `Sea Witch Tower.png`.
3. Paint green light into the windows and the door on a copy, put the unlit
   alpha back: `Sea Witch Tower lit.png`.
4. Proof sheet at 104 x 130 on black and on parchment: the door reads, no
   halo.
5. Copy both into `Documents/Maelstrom VTT/Dice Towers`.
6. `kraken_tower` `list`: `{ "id": "lib/Sea Witch Tower.png", "name": "Sea
   Witch Tower", "group": "Maelstrom assets" }`, no twin listed. `style` with
   that id; `kraken_table_options` `towerExternal: true`; `on`; screenshot:
   the windows glow green. `off`; settings put back.
7. Hand over: the two paths, the id `lib/Sea Witch Tower.png`, and "choose it
   in Settings > Dice Tower; it shows when Dice tower on the table is ticked".
