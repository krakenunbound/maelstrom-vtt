<!-- kraken-vtt guide: Maelstrom writes this file and keeps it up to date. Edit a copy, not this one. -->
# Dice packs

Drop a **dice pack**, a `.kpack` file, in this folder to add dice sets to
Maelstrom VTT. Every seat at your table can then choose them: you, and your
players in their browsers (they install nothing; your computer sends them the
sets). They appear in the **Dice** window under **Dice sets**, in the group the
pack names (such as `Classes`), or in a group named after the pack. (This
folder is still under `Maelstrom VTT`, Maelstrom VTT's old name, until a later
release moves it.)

Each seat reads the list of packs when it joins the table: to see a new pack,
leave the table and host it again, and players reload their page.

**To make a pack**, show your AI agent **`DICE-SET-SKILL.md`** (in this folder)
and describe the dice you want, for example: *"Follow DICE-SET-SKILL.md and
make me six undead dice sets: bone, grave stone, ghost light."* That file is
the whole procedure; its tool, `dice_pack.py`, is beside it. The same guide is
`skills/dice-set/SKILL.md` in the Maelstrom VTT repository:
https://github.com/krakenunbound/maelstrom-vtt/blob/main/skills/dice-set/SKILL.md

**To share a pack**, send the `.kpack` file. The other GM drops it in their
own Dice folder. Do not rename it: a pack is known by its file name.

`Kraken Sea Glass.kpack` came with this folder as an example.

Older dice packs made as a folder (or a `.zip`) with a `dice.json` are still
read. A `.kpack` of the same name wins over one.
