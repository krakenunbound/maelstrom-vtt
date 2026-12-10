---
name: gm-icons
description: Make a GM icon for Maelstrom VTT (MVTT) - the small picture beside everything the GM says in chat - as a bold, transparent square that reads at 34 pixels, filed in the GM Icons folder and checked with kraken_decal. Use when a user asks an agent for a GM icon, a chat icon or a GM avatar for MVTT.
---

# GM icons for Maelstrom VTT

Maelstrom VTT (MVTT, formerly Maelstrom VTT) is a virtual tabletop. Read from
MVTT's code (`electron/decals.cjs`, `src/ui/ChatDock.tsx`,
`src/desktop.css`).

## What it is

- The picture beside every chat line the GM speaks, for the whole table.
- Shown at **34 x 34 pixels**, whole (not cropped), with slightly rounded
  corners and a small dark drop shadow, on the chat panel, whose colour
  follows the table's theme (MVTT has dark and light themes).
- The GM chooses it in **Settings > GM Icon** or with `/gmicon` in chat.
  The choice follows the GM into new campaigns. `""` shows the name alone.
- MVTT ships a set (The Kraken, d20, GM Screen, Hooded Storyteller, Dragon
  Eye...). Pictures in the folder are added to it.

## What to make

- **Square, 256 x 256 to 512 x 512, PNG or WebP with real transparency.**
  At most 30 MB (a few hundred KB is plenty).
- One bold shape with strong edges and little fine detail. Fill the square;
  leave only a small margin.
- A dark outline or a light rim so it reads on dark and light chat panels.
- No text, no letters.

## Where it goes

- `Documents/Maelstrom VTT/GM Icons/` (Windows:
  `C:\Users\<you>\Documents\Maelstrom VTT\GM Icons`; Linux:
  `~/Documents/Maelstrom VTT/GM Icons`).
- The file name is the label; a leading number only orders
  (`14 Lantern Bearer.png` is "Lantern Bearer").
- A subfolder (one level) makes a set of its own in the picker.
- Read again every 15 seconds, or on **Folders > Refresh**.

## Procedure

1. Generate a square emblem on a plain background, no text.
2. Remove the background (real alpha; transparent corners; no halo).
3. Shrink a copy to 34 pixels and look at it. If you cannot tell what it
   is, simplify the shape and thicken the edges.
4. Save as PNG or WebP into `GM Icons/`.
5. Test: `kraken_decal` `{ "kind": "gmicon", "action": "list" }` gives its
   `id`; `{ "kind": "gmicon", "action": "set", "id": "<id>" }` puts it up
   (or `action: "import"` with `path` copies it in and puts it up). Say
   something in chat as the GM and look with `kraken_ui_screenshot`, in a
   light and a dark theme. A campaign must be hosted. These steps come from
   the tool's description.

## Checklist

- [ ] Square, 256 to 512 px, real alpha, no text.
- [ ] Readable at 34 px on dark and light chat panels.
- [ ] In `GM Icons/`, named as it should be listed.
- [ ] Set with `kraken_decal` `kind: "gmicon"` and looked at in chat.
