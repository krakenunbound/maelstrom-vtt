<!-- kraken-vtt guide: Kraken writes this file and keeps it up to date. Edit a copy, not this one. -->
# Art Packs

Character and creature art, one `.kpack` file a pack, read where it is
(nothing is unpacked).

Maelstrom VTT's own four packs:

- **Monsters**: a portrait and a token for each creature. A creature with no
  picture of its own takes the one of its kind.
- **Fantasy Characters**: portraits and tokens by Race, class and gender for
  the fantasy games, and the faces of people in any game (a guard, a goblin
  chief).
- **Sci-fi Characters**: the same for science fiction games.
- **Horror & Modern Characters**: the same for horror and modern games.

The Windows installer's **Art packs** page downloads the ones you tick into
this folder. You can also get them from Maelstrom VTT's start screen (**Art
packs**), or download them from the
[art-packs release](https://github.com/krakenunbound/maelstrom-vtt/releases/tag/art-packs)
and put them here yourself.

**Your own art packs** go here too: a `.kpack` whose `kraken-pack.json` says
`"kind": "art-pack"`, holding character pairs (new characters get one by
Race, class and gender) and creature art (found by the creature's name).
Give it a file name of its own, not one of the four above. To share it,
send the one file.

Maelstrom VTT reads this folder with its art pickers (every 30 seconds, or
at once on **Folders > Refresh**). Taking a pack out takes its pictures
away; a character that uses one shows a letter until the pack is back.
Copy this folder to another computer and the art comes along.

The full guide, for you or an AI agent, with the pack's format:
`skills/art-pack/SKILL.md` in Maelstrom VTT's source,
https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/art-pack/SKILL.md
