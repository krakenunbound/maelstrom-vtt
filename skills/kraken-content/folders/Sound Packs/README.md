<!-- kraken-vtt guide: Kraken writes this file and keeps it up to date. Edit a copy, not this one. -->
# Sound Packs

Sound effects, ambience, music and voices for Maelstrom VTT, as packs. Each
pack is one `.kpack` file, read where it is (nothing is unpacked). Put a pack
here and its sounds play: a weapon's swing and hit, armour taking the blow,
spells, creatures, doors and traps on the map, the ambience of a cave or a
forest, music, spoken lines.

Maelstrom itself ships only the table's own sounds (crits, fumbles,
initiative, saving throws, surprise, a new turn, a level gained; the dice make
their own clatter). Maelstrom's own packs (Music, Ambience, Sound Effects,
Chat Triggers) download from the start screen into this folder. Anything else
comes from packs you make or are given.

## What a pack holds

A zip with `kraken-pack.json` (`"kind": "sound-pack"`) and sounds at
`<kind>/<folder>/<file>`. The kinds are `sfx`, `ambience`, `music` and
`oneshots` (voices): `sfx/Weapons/Sword/Hit/`, `sfx/Doors/Rusty/Open/`,
`ambience/Cave/`, `music/Battle/`, `oneshots/Guard/`. Sounds are `.mp3`, `.ogg`,
`.oga`, `.opus`, `.wav`, `.m4a`, `.webm` or `.flac`. Each folder plays one of
its sounds at random, so five files in `sfx/Weapons/Axe/Hit/` give five
different axe hits. Every folder Maelstrom listens for is listed in
`docs/sound-folders.md` in Maelstrom's source.

## Making a pack

- In the app: the **Sound** window's **Make a pack** tab. Its draft is the
  `Make a pack` folder here; **Create pack** writes `<Name>.kpack` into this
  folder.
- From a folder laid out as above, with Maelstrom's source:

      node scripts/build-sound-packs.mjs "<your folder>" "<this folder>" --name "My Weapons" --id my-weapons

The whole guide (where sounds may come from, formats, loudness, loops, every
folder, testing, a worked example) is the sound-pack skill:
`skills/sound-pack/SKILL.md` in Maelstrom's source, or
https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/sound-pack/SKILL.md

## Which sound wins

A sound with the same path replaces another: your own loose sounds (the
**Sound** window's **Sounds folder**) win over a pack's, and a pack's win over
the app's. Two packs with the same path: the one whose file name sorts last. A
sound with a new file name in the same folder joins that folder's random
choice instead.

Maelstrom reads only `.kpack` files at the top of this folder, again within
ten seconds of a change, or at once after **Folders > Refresh**. A pack's
credits (CREDITS.txt) and its own chat triggers (triggers.json) are inside it,
at its top; the Sound window's Packs tab shows them. Copy this folder to another computer and the sounds
come along.
