# Art review 1.0: Map Studio maps and H3 portraits

The agent's choices for the two review items in todo.md ("Art and maps for the books"), made for the GM on 2026-12-04. Every choice is listed so any one can be undone.

## Summary

- **Maps:** 16 Map Studio candidates (`games/*/maps/*-studio.*`; the todo says 15). All 16 were already wired into their books before this review (commits cb734b49 and 7e0b14d2). Kept 14 studio maps; put 2 back to the old maps (Fate's *Lighthouse at Gull's End*, whose scenes name each zone by its outline colour).
- **Portraits:** 685 pairs on the sheets in `release/h3-review/`. Swapped 4 (Basic Fantasy). Kept the old picture for 352 (Basic Fantasy 241, Fate 27, Forged in the Dark 15, Ironsworn and Starforged 69). SRD 5.2.1 (328) and Cairn's centaur (1) were already H3 before this review (the GM's pick, commits ed64ee20 and 632fc3b9) and are unchanged.
- Walls: each kept studio map uses its own `-studio.walls.json`; each map put back uses its old `maps/<name>.walls.json`. Every studio walls file was drawn over its picture and checked by eye.

## How to undo

**A map** (studio to old, or back): in the adventure's `.mjs` (named in the table), the map's walls file and picture go together: `maps/<name>-studio.walls.json` with `maps/<name>-studio.webp`, or `maps/<name>.walls.json` with `art/<name>.webp`. Gull's End: `git revert cd2f4c2d` brings the studio maps back. Then `npm run build-games` and `npm run build-packs`.

**A swapped portrait** (back to the old one): `git checkout 9411d41f~1 -- games/basic-fantasy/art/npc/<key>.webp games/basic-fantasy/art/tokens/<key>.webp`, remove the key's `"h3"` line under `open.basic-fantasy.models` in `games/tools/art-list.json`, then `npm run build-games`.

**A kept portrait** (to take the H3 one instead): from `F:\kraken-h3-staging\games__<game>__art__npc__<key>.png`, save a 768x768 WebP (quality 82) as `games/<game>/art/npc/<key>.webp` and a 256x256 WebP (quality 84) of it as `games/<game>/art/tokens/<key>.webp`, add `"<key>": "h3"` to `open.<game>.models` in art-list.json, then `npm run build-games`.

**An SRD portrait** (back to the pre-H3 painting): `git checkout b1725822 -- games/srd-5e/art/npc/<key>.webp games/srd-5e/art/tokens/<key>.webp`, then `npm run build-games`.

## For the GM: SRD H3 portraits worth a second look

SRD 5.2.1 went all-H3 by the GM's pick; these H3 pictures show the wrong creature or a frame, and the old painting (b1725822) may be the better one. After 1.0.1 (phase 6) all 13 went back to the old painting, which shows the right creature with no frame in every case.

- `hawk`: H3 shows a cat-like beast
- `raven`: H3 shows a furry cat-like beast
- `will-o-wisp`: H3 shows a creature holding an orb
- `swarm-of-bats`: H3 is one bat-man
- `animated-flying-sword`: H3 adds a furry creature holding the sword
- `xorn`: H3 has a letter-like T on it
- `piranha`: H3 is a lizard-like creature
- `darkmantle`: H3 is a screaming baby-like figure
- `swarm-of-crawling-claws`: H3 is a crawling zombie, not hands
- `goat`: H3 has a white frame
- `giant-seahorse`: H3 is a small framed card
- `red-dragon-wyrmling`: H3 has dark side bars
- `ice-devil`: H3 has dark side bars

Also noticed, not art: in `games/basic-fantasy/data/monsters.json` the three Water elementals (device, spell, staff) carry the Wood elemental's text.

## Maps

| Game | Adventure | Map | Choice | Reason |
|---|---|---|---|---|
| descending-darkness | The Empty Watchtower | watchtower-yard | kept studio | textured yard, ruined wall, cobbled path; walls and doors on the drawn walls |
| descending-darkness | The Empty Watchtower | watchtower-upper | kept studio | real furniture and fire pit instead of flat shapes; the one door where the passage meets |
| descending-darkness | The Empty Watchtower | watchtower-crypt | kept studio | coffins with skeletons, altar, braziers read at a glance; secret door into the treasure niche |
| apeira-astra | Salvage Rights | kestrel-deck1 | kept studio | cargo hold, bunks, medbay and stairwell all read; consistent sci-fi art (loses the starfield, minor) |
| apeira-astra | Salvage Rights | kestrel-deck2 | kept studio | bridge consoles, cryo pods, reactor read; doors in every gap |
| apeira-astra | A Lamp in the Rock | harrow-cut | kept studio | a real rock cut with containers and a lit station; cave wall follows the rock edge |
| apeira-astra | A Lamp in the Rock | harrow-midships | kept studio | rooms, rubble-choked corridor and reactor read; walls match |
| basic-fantasy | The Mill at Hob's Ford | hobs-ford-mill | kept studio | stream, sluice, millstone and stores; front door and inner door where drawn |
| basic-fantasy | The Mill at Hob's Ford | hobs-ford-cellars | kept studio | better throughout; one weak spot: the shrine's black pool is a blurred dark rectangle |
| cairn | Trouble in Twin Lakes | deadmill | kept studio | autumn wood, road and mill with its millstone; door on the front |
| cairn | Trouble in Twin Lakes | temple | kept studio | fungus gardens, well and stair read; secret doors in the west wall |
| forged-dark | The Brine Street Job | counting-house | kept studio | desks, office, vault, dock over the canal; secret door behind the bookcase |
| ironsworn | The Cinder Barrow | cinder-barrow | kept studio | snowy mouth, tombs, altar, flooded side passage; consistent scale |
| ironsworn | The Silent Hulk | silent-hulk | kept studio | cryo bay, galley, cargo, reactor, bridge; doors in every gap |
| fate | The Lighthouse at Gull's End | strand | kept OLD | the scene names its five zones by outline colour (Blue: The Surf...); the studio map has no zone outlines |
| fate | The Lighthouse at Gull's End | lighthouse | kept OLD | same: five zones named by colour; the studio map (nicer art) has no outlines |

## Portraits

Sheet.number is the position on `release/h3-review/<game>/sheet-NNN.jpg` (left the old picture, right the H3).


### basic-fantasy (245)

| Sheet | Key | Choice | Reason |
|---|---|---|---|
| 1.1 | african-elephant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.2 | alicorn | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.3 | ant-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.4 | ant-huge | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.5 | ant-large | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.6 | antelope | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.7 | ape-carnivorous | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.8 | asiatic-elephant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.9 | assassin-vine | kept old | H3 closer to a vine but plain; not clearly better |
| 1.10 | aurochs | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.11 | barkling | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.12 | basilisk-common | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.13 | basilisk-greater | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.14 | bat | kept old | H3 is a bat-winged humanoid |
| 1.15 | bear-black | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.16 | bear-cave | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.17 | bear-grizzly-or-brown | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.18 | bear-polar | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.19 | bee-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 1.20 | beetle-giant-bombardier | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.1 | beetle-giant-fire | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.2 | beetle-giant-oil | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.3 | beetle-giant-tiger | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.4 | bison | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.5 | black-pudding | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.6 | black-rhino | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.7 | blink-dog | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.8 | blood-rose | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.9 | boar | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.10 | box-turtle | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.11 | bugbear | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.12 | caecilia-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.13 | cattle | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.14 | cave-locust-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.15 | caveman | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.16 | centaur | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.17 | centipede-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.18 | cheetah | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.19 | chimera | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 2.20 | cockatrice | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.1 | common-deceiver | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.2 | common-lizard-man | **swapped to H3** | old showed two frog-headed men; H3 is one lizard man |
| 3.3 | crab-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.4 | device-elemental-air | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.5 | device-elemental-earth | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.6 | device-elemental-fire | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.7 | device-elemental-lightning | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.8 | device-elemental-metal | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.9 | device-elemental-water | **swapped to H3** | old was a flesh goblin standing in waves; H3 is water |
| 3.10 | dinosaur-deinonychus | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.11 | dinosaur-stegosaurus | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.12 | dinosaur-triceratops | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.13 | dinosaur-tyrannosaurus-rex | kept old | H3 has a white frame |
| 3.14 | dire-wolf | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.15 | djinni | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.16 | doppleganger | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.17 | dragon-cloud | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.18 | dragon-desert | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.19 | dragon-forest | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 3.20 | dragon-ice | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.1 | dragon-mountain | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.2 | dragon-plains | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.3 | dragon-sea | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.4 | dragon-swamp | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.5 | dragon-turtle | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.6 | dryad | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.7 | eagle-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.8 | eagle | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.9 | efreeti | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.10 | emu | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.11 | falcon | kept old | H3 is a dragon-bird |
| 4.12 | fish-giant-bass | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.13 | fish-giant-catfish | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.14 | fish-giant-piranha | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.15 | fly-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.16 | frog-giant-and-toad-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.17 | gargoyle | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.18 | gelatinous-cube | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.19 | ghast | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 4.20 | ghost | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.1 | ghoul | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.2 | giant-barracuda | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.3 | giant-bat | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.4 | giant-cloud | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.5 | giant-crocodile | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.6 | giant-cyclops | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.7 | giant-fire | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.8 | giant-frost | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.9 | giant-hawk | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.10 | giant-hill | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.11 | giant-mountain | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.12 | giant-rat | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.13 | giant-roc | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.14 | giant-stone | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.15 | giant-storm | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.16 | gnoll | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.17 | gnome | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.18 | goblin | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.19 | golem-amber | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 5.20 | golem-bone | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.1 | golem-bronze | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.2 | golem-clay | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.3 | golem-flesh | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.4 | golem-iron | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.5 | golem-stone | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.6 | golem-wood | kept old | H3 has a white frame |
| 6.7 | gorgon | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.8 | greater-deceiver | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.9 | griffon | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.10 | hangman-tree | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.11 | harpy | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.12 | hellhound | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.13 | hippogriff | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.14 | hobgoblin | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.15 | huge-barracuda | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.16 | hydra | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.17 | hyena | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.18 | hyenodon | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.19 | insect-swarm | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 6.20 | invisible-stalker | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.1 | ironbane | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.2 | jaguar | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.3 | jelly-black | kept old | H3 jellies are abstract shapes |
| 7.4 | jelly-glass | kept old | H3 jellies are abstract shapes |
| 7.5 | jelly-gray | kept old | H3 is a melting beast |
| 7.6 | jelly-green | kept old | H3 is a winged slime |
| 7.7 | jelly-ochre | kept old | H3 jellies are abstract shapes |
| 7.8 | kobold | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.9 | large-crocodile | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.10 | large-roc | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.11 | leech-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.12 | leopard-panther | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.13 | lion | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.14 | living-statue-crystal | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.15 | living-statue-iron | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.16 | living-statue-stone | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.17 | lizard-giant-draco | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.18 | lizard-giant-gecko | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.19 | lizard-giant-horned-chameleon | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 7.20 | lizard-giant-tuatara | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.1 | lycanthrope-werebear | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.2 | lycanthrope-wereboar | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.3 | lycanthrope-wererat | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.4 | lycanthrope-weretiger | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.5 | lycanthrope-werewolf | kept old | H3 is a fox-like beast, not a werewolf |
| 8.6 | mammoth | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.7 | manticore | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.8 | mastodon | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.9 | medusa | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.10 | mermaid | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.11 | minotaur | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.12 | mountain-lion | kept old | H3 painted a tiger |
| 8.13 | mummy | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.14 | nixie | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.15 | normal-crocodile | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.16 | normal-dog | **swapped to H3** | old showed a gnome riding the dog; H3 is just a dog |
| 8.17 | normal-hawk | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.18 | normal-rat | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.19 | normal-roc | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 8.20 | normal-wolf | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.1 | octopus-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.2 | ogre | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.3 | orc | kept old | H3 carries lettering |
| 9.4 | ostrich | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.5 | owl | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.6 | owlbear | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.7 | parrot-or-cockatiel | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.8 | pegasus | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.9 | pixie | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.10 | pteranodon | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.11 | pterodactyl | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.12 | purple-worm | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.13 | rhagodessa-giant | kept old | H3 is a horse |
| 9.14 | riding-dog | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.15 | rock-baboon | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.16 | rot-grub | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.17 | rust-monster | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.18 | sabre-tooth-cat | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.19 | salamander-flame | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 9.20 | salamander-frost | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.1 | salamander-lightning | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.2 | salamander-sand | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.3 | scorpion-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.4 | sea-serpent | kept old | H3 has wings |
| 10.5 | shadow | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.6 | shark-bull | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.7 | shark-great-white | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.8 | shark-mako | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.9 | shrew-common-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.10 | shrew-venomous-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.11 | shrieker | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.12 | skeletaire | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.13 | skeleton | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.14 | snake-giant-rattlesnake | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.15 | snake-pit-viper | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.16 | snake-python | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.17 | snake-sea | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.18 | snake-spitting-cobra | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.19 | snapping-turtle | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 10.20 | spectre | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.1 | spell-elemental-air | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.2 | spell-elemental-earth | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.3 | spell-elemental-fire | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.4 | spell-elemental-lightning | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.5 | spell-elemental-metal | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.6 | spell-elemental-water | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.7 | spider-giant-black-widow | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.8 | spider-giant-crab | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.9 | spider-giant-tarantula | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.10 | sprite | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.11 | squid-giant-female | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.12 | squid-giant-male | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.13 | staff-elemental-air | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.14 | staff-elemental-earth | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.15 | staff-elemental-fire | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.16 | staff-elemental-lightning | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.17 | staff-elemental-metal | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.18 | staff-elemental-water | **swapped to H3** | old was a flesh goblin in a splash; H3 is a figure made of water |
| 11.19 | stirge | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 11.20 | strangle-vine | kept old | H3 is a lizard |
| 12.1 | subterranean-lizard-man | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.2 | tentacle-worm | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.3 | tiger | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.4 | titanothere | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.5 | treant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.6 | troll | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.7 | trollkin-adolescent | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.8 | trollkin-infant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.9 | trollkin-juvenile | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.10 | trollwife | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.11 | unicorn | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.12 | urgoblin | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.13 | vampire | kept old | H3 is a winged ghoul |
| 12.14 | water-termite-giant | kept old | neither matches; old kept |
| 12.15 | weasel-giant-or-ferret-giant | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.16 | whale-killer | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.17 | whale-narwhal | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.18 | whale-sperm | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 12.19 | wight | kept old | H3 is a winged beast |
| 12.20 | woolly-rhino | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 13.1 | wraith | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 13.2 | wyvern | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 13.3 | yellow-mold | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 13.4 | zombie | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |
| 13.5 | zombraire | kept old | old: one consistent painted set; H3 (flat cut-out style) not clearly better |

### fate (27)

| Sheet | Key | Choice | Reason |
|---|---|---|---|
| 1.1 | abigail-zhao | kept old | old: consistent coastal style; H3 not clearly better |
| 1.2 | barathar-smuggler-queen-of-the-sindral-reach | kept old | old: consistent coastal style; H3 not clearly better |
| 1.3 | baron-von-darkness | kept old | old: consistent coastal style; H3 not clearly better |
| 1.4 | bethesda-flushing-phd | kept old | old: consistent coastal style; H3 not clearly better |
| 1.5 | captain-mercy-sloane | kept old | old: consistent coastal style; H3 not clearly better |
| 1.6 | collegia-arcana-court-mage | kept old | old: consistent coastal style; H3 not clearly better |
| 1.7 | corin-gale | kept old | old: consistent coastal style; H3 not clearly better |
| 1.8 | cyclops-house-bully | kept old | old: consistent coastal style; H3 not clearly better |
| 1.9 | forward-scout | kept old | old: consistent coastal style; H3 not clearly better |
| 1.10 | gang-of-thugs | kept old | H3 is a small framed card |
| 1.11 | ilsa-fenwright | kept old | H3 drops her lantern and changes her face |
| 1.12 | isolde-varr-the-keeper | kept old | old: consistent coastal style; H3 not clearly better |
| 1.13 | maren-hask | kept old | old: consistent coastal style; H3 not clearly better |
| 1.14 | og-the-strong | kept old | old: consistent coastal style; H3 not clearly better |
| 1.15 | old-finn-landon-s-mentor | kept old | old: consistent coastal style; H3 not clearly better |
| 1.16 | reth-of-the-andrali-resistance | kept old | old: consistent coastal style; H3 not clearly better |
| 1.17 | rook-tallow | kept old | H3 has white side bars |
| 1.18 | sky-shark | kept old | old: consistent coastal style; H3 not clearly better |
| 1.19 | sloane-s-deckhand | kept old | old: consistent coastal style; H3 not clearly better |
| 1.20 | steel-assassin | kept old | old: consistent coastal style; H3 not clearly better |
| 2.1 | street-gang-tough | kept old | old: consistent coastal style; H3 not clearly better |
| 2.2 | tam-coller-the-lamp-snuffer | kept old | H3 has a white frame |
| 2.3 | tavern-keeper | kept old | old: consistent coastal style; H3 not clearly better |
| 2.4 | teran-the-swift-thief-extraordinaire | kept old | old: consistent coastal style; H3 not clearly better |
| 2.5 | trained-thug | kept old | old: consistent coastal style; H3 not clearly better |
| 2.6 | voltaire | kept old | old: consistent coastal style; H3 not clearly better |
| 2.7 | wrecker | kept old | old: consistent coastal style; H3 not clearly better |

### forged-dark (15)

| Sheet | Key | Choice | Reason |
|---|---|---|---|
| 1.1 | captain-merrow-haske | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.2 | doctor-liesl-varn | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.3 | ebbe-strand | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.4 | gang-of-adepts | kept old | H3 is comic |
| 1.5 | gang-of-rooks | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.6 | gang-of-rovers | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.7 | gang-of-skulks | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.8 | gang-of-thugs | kept old | H3 shows near-naked brawlers |
| 1.9 | gaunt-bastien | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.10 | grey-lanterns-toughs | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.11 | master-aldous-fenwick | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.12 | mirelle-ashgrove | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.13 | mother-corvane | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.14 | night-guards | kept old | old: consistent canal-night style; H3 not clearly better |
| 1.15 | quill | kept old | old: consistent canal-night style; H3 not clearly better |

### ironsworn (69)

| Sheet | Key | Choice | Reason |
|---|---|---|---|
| 1.1 | barrow-dead | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.2 | cave-bear | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.3 | chimera | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.4 | chiton-drone-pack | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.5 | chiton-queen | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.6 | chiton | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.7 | cinder-hound | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.8 | colossus | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.9 | convergent-crystallid | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.10 | crystallid | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.11 | devotant-of-the-colossi | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.12 | dowser | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.13 | drift-pirate | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.14 | elder-worm | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.15 | ember-wisp | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.16 | enforcer | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.17 | firestorm-dropship | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.18 | firestorm-raiding-team | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.19 | firestorm-trooper | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 1.20 | flarewing-shark | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.1 | flowering-puppet-vine | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.2 | frost-wyrm | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.3 | fury | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.4 | ghost-ship | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.5 | ghost | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.6 | gnawling-brood-mother | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.7 | gnawling | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.8 | hill-giant | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.9 | hover-prowlers | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.10 | howlcat-pack | kept old | H3 is a small framed card |
| 2.11 | howlcat | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.12 | hungry-wolf | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.13 | infected-bot | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.14 | iron-auger | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.15 | machine-mites | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.16 | marsh-lurker | kept old | H3 is an abstract white shape |
| 2.17 | mega-flarewing | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.18 | pale-flame-cultist | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 2.19 | pirate-boarding-party | kept old | H3 is a small framed card |
| 2.20 | pirate-cutlass | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.1 | planet-eater | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.2 | puppet-vine | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.3 | pyralis-youngling | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.4 | pyralis | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.5 | raider-chieftain | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.6 | raider | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.7 | risen | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.8 | roost-swarm | kept old | H3 is a small framed card |
| 3.9 | scourge-ship | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.10 | scrap-bandit | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.11 | servitor | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.12 | shepherd-pod | kept old | H3 is a small framed card |
| 3.13 | sicklehorn-matriarch | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.14 | sicklehorn-stampede | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.15 | sicklehorn | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.16 | sky-roost | kept old | H3 is a small framed card |
| 3.17 | swarm-of-crows | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.18 | technoplasm | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.19 | the-ash-crowned-warden | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 3.20 | void-shepherd | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 4.1 | war-rig | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 4.2 | warden-cohort | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 4.3 | warden | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 4.4 | water-witcher | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 4.5 | wild-boar | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 4.6 | wisp-congregation | kept old | H3 is a framed doorway |
| 4.7 | wolf-pack | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 4.8 | worldbreaker-brood | kept old | old: consistent teal-and-rust style; H3 not clearly better |
| 4.9 | worldbreaker | kept old | old: consistent teal-and-rust style; H3 not clearly better |

### cairn (1)

| Sheet | Key | Choice | Reason |
|---|---|---|---|
| 1.1 | centaur | already H3, unchanged | won side by side earlier (632fc3b9) |

### srd-5e (328)

| Sheet | Key | Choice | Reason |
|---|---|---|---|
| 1.1 | aboleth | already H3, unchanged | GM's pick (ed64ee20) |
| 1.2 | adult-black-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.3 | adult-blue-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.4 | adult-brass-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.5 | adult-bronze-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.6 | adult-copper-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.7 | adult-gold-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.8 | adult-green-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.9 | adult-red-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.10 | adult-silver-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.11 | adult-white-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.12 | air-elemental | already H3, unchanged | GM's pick (ed64ee20) |
| 1.13 | allosaurus | already H3, unchanged | GM's pick (ed64ee20) |
| 1.14 | ancient-black-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.15 | ancient-blue-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.16 | ancient-brass-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.17 | ancient-bronze-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.18 | ancient-copper-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.19 | ancient-gold-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 1.20 | ancient-green-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 2.1 | ancient-red-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 2.2 | ancient-silver-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 2.3 | ancient-white-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 2.4 | animated-armor | already H3, unchanged | GM's pick (ed64ee20) |
| 2.5 | animated-flying-sword | already H3, unchanged | GM's pick (ed64ee20); second look: H3 adds a furry creature holding the sword |
| 2.6 | animated-rug-of-smothering | already H3, unchanged | GM's pick (ed64ee20) |
| 2.7 | ankheg | already H3, unchanged | GM's pick (ed64ee20) |
| 2.8 | ankylosaurus | already H3, unchanged | GM's pick (ed64ee20) |
| 2.9 | ape | already H3, unchanged | GM's pick (ed64ee20) |
| 2.10 | archelon | already H3, unchanged | GM's pick (ed64ee20) |
| 2.11 | archmage | already H3, unchanged | GM's pick (ed64ee20) |
| 2.12 | assassin | already H3, unchanged | GM's pick (ed64ee20) |
| 2.13 | awakened-shrub | already H3, unchanged | GM's pick (ed64ee20) |
| 2.14 | awakened-tree | already H3, unchanged | GM's pick (ed64ee20) |
| 2.15 | axe-beak | already H3, unchanged | GM's pick (ed64ee20) |
| 2.16 | azer-sentinel | already H3, unchanged | GM's pick (ed64ee20) |
| 2.17 | baboon | already H3, unchanged | GM's pick (ed64ee20) |
| 2.18 | badger | already H3, unchanged | GM's pick (ed64ee20) |
| 2.19 | balor | already H3, unchanged | GM's pick (ed64ee20) |
| 2.20 | bandit-captain | already H3, unchanged | GM's pick (ed64ee20) |
| 3.1 | bandit | already H3, unchanged | GM's pick (ed64ee20) |
| 3.2 | barbed-devil | already H3, unchanged | GM's pick (ed64ee20) |
| 3.3 | basilisk | already H3, unchanged | GM's pick (ed64ee20) |
| 3.4 | bat | already H3, unchanged | GM's pick (ed64ee20) |
| 3.5 | bearded-devil | already H3, unchanged | GM's pick (ed64ee20) |
| 3.6 | behir | already H3, unchanged | GM's pick (ed64ee20) |
| 3.7 | berserker | already H3, unchanged | GM's pick (ed64ee20) |
| 3.8 | black-bear | already H3, unchanged | GM's pick (ed64ee20) |
| 3.9 | black-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 3.10 | black-pudding | already H3, unchanged | GM's pick (ed64ee20) |
| 3.11 | blink-dog | already H3, unchanged | GM's pick (ed64ee20) |
| 3.12 | blood-hawk | already H3, unchanged | GM's pick (ed64ee20) |
| 3.13 | blue-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 3.14 | boar | already H3, unchanged | GM's pick (ed64ee20) |
| 3.15 | bone-devil | already H3, unchanged | GM's pick (ed64ee20) |
| 3.16 | brass-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 3.17 | bronze-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 3.18 | brown-bear | already H3, unchanged | GM's pick (ed64ee20) |
| 3.19 | bugbear-stalker | already H3, unchanged | GM's pick (ed64ee20) |
| 3.20 | bugbear-warrior | already H3, unchanged | GM's pick (ed64ee20) |
| 4.1 | bulette | already H3, unchanged | GM's pick (ed64ee20) |
| 4.2 | camel | already H3, unchanged | GM's pick (ed64ee20) |
| 4.3 | cat | already H3, unchanged | GM's pick (ed64ee20) |
| 4.4 | centaur-trooper | already H3, unchanged | GM's pick (ed64ee20) |
| 4.5 | chain-devil | already H3, unchanged | GM's pick (ed64ee20) |
| 4.6 | chimera | already H3, unchanged | GM's pick (ed64ee20) |
| 4.7 | chuul | already H3, unchanged | GM's pick (ed64ee20) |
| 4.8 | clay-golem | already H3, unchanged | GM's pick (ed64ee20) |
| 4.9 | cloaker | already H3, unchanged | GM's pick (ed64ee20) |
| 4.10 | cloud-giant | already H3, unchanged | GM's pick (ed64ee20) |
| 4.11 | cockatrice | already H3, unchanged | GM's pick (ed64ee20) |
| 4.12 | commoner | already H3, unchanged | GM's pick (ed64ee20) |
| 4.13 | constrictor-snake | already H3, unchanged | GM's pick (ed64ee20) |
| 4.14 | copper-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 4.15 | couatl | already H3, unchanged | GM's pick (ed64ee20) |
| 4.16 | crab | already H3, unchanged | GM's pick (ed64ee20) |
| 4.17 | crocodile | already H3, unchanged | GM's pick (ed64ee20) |
| 4.18 | cultist-fanatic | already H3, unchanged | GM's pick (ed64ee20) |
| 4.19 | cultist | already H3, unchanged | GM's pick (ed64ee20) |
| 4.20 | darkmantle | already H3, unchanged | GM's pick (ed64ee20); second look: H3 is a screaming baby-like figure |
| 5.1 | death-dog | already H3, unchanged | GM's pick (ed64ee20) |
| 5.2 | deer | already H3, unchanged | GM's pick (ed64ee20) |
| 5.3 | deva | already H3, unchanged | GM's pick (ed64ee20) |
| 5.4 | dire-wolf | already H3, unchanged | GM's pick (ed64ee20) |
| 5.5 | djinni | already H3, unchanged | GM's pick (ed64ee20) |
| 5.6 | doppelganger | already H3, unchanged | GM's pick (ed64ee20) |
| 5.7 | draft-horse | already H3, unchanged | GM's pick (ed64ee20) |
| 5.8 | dragon-turtle | already H3, unchanged | GM's pick (ed64ee20) |
| 5.9 | dretch | already H3, unchanged | GM's pick (ed64ee20) |
| 5.10 | drider | already H3, unchanged | GM's pick (ed64ee20) |
| 5.11 | druid | already H3, unchanged | GM's pick (ed64ee20) |
| 5.12 | dryad | already H3, unchanged | GM's pick (ed64ee20) |
| 5.13 | dust-mephit | already H3, unchanged | GM's pick (ed64ee20) |
| 5.14 | eagle | already H3, unchanged | GM's pick (ed64ee20) |
| 5.15 | earth-elemental | already H3, unchanged | GM's pick (ed64ee20) |
| 5.16 | efreeti | already H3, unchanged | GM's pick (ed64ee20) |
| 5.17 | elephant | already H3, unchanged | GM's pick (ed64ee20) |
| 5.18 | elk | already H3, unchanged | GM's pick (ed64ee20) |
| 5.19 | erinyes | already H3, unchanged | GM's pick (ed64ee20) |
| 5.20 | ettercap | already H3, unchanged | GM's pick (ed64ee20) |
| 6.1 | ettin | already H3, unchanged | GM's pick (ed64ee20) |
| 6.2 | fire-elemental | already H3, unchanged | GM's pick (ed64ee20) |
| 6.3 | fire-giant | already H3, unchanged | GM's pick (ed64ee20) |
| 6.4 | flesh-golem | already H3, unchanged | GM's pick (ed64ee20) |
| 6.5 | flying-snake | already H3, unchanged | GM's pick (ed64ee20) |
| 6.6 | frog | already H3, unchanged | GM's pick (ed64ee20) |
| 6.7 | frost-giant | already H3, unchanged | GM's pick (ed64ee20) |
| 6.8 | gargoyle | already H3, unchanged | GM's pick (ed64ee20) |
| 6.9 | gelatinous-cube | already H3, unchanged | GM's pick (ed64ee20) |
| 6.10 | ghast | already H3, unchanged | GM's pick (ed64ee20) |
| 6.11 | ghost | already H3, unchanged | GM's pick (ed64ee20) |
| 6.12 | ghoul | already H3, unchanged | GM's pick (ed64ee20) |
| 6.13 | giant-ape | already H3, unchanged | GM's pick (ed64ee20) |
| 6.14 | giant-badger | already H3, unchanged | GM's pick (ed64ee20) |
| 6.15 | giant-bat | already H3, unchanged | GM's pick (ed64ee20) |
| 6.16 | giant-boar | already H3, unchanged | GM's pick (ed64ee20) |
| 6.17 | giant-centipede | already H3, unchanged | GM's pick (ed64ee20) |
| 6.18 | giant-constrictor-snake | already H3, unchanged | GM's pick (ed64ee20) |
| 6.19 | giant-crab | already H3, unchanged | GM's pick (ed64ee20) |
| 6.20 | giant-crocodile | already H3, unchanged | GM's pick (ed64ee20) |
| 7.1 | giant-eagle | already H3, unchanged | GM's pick (ed64ee20) |
| 7.2 | giant-elk | already H3, unchanged | GM's pick (ed64ee20) |
| 7.3 | giant-fire-beetle | already H3, unchanged | GM's pick (ed64ee20) |
| 7.4 | giant-frog | already H3, unchanged | GM's pick (ed64ee20) |
| 7.5 | giant-goat | already H3, unchanged | GM's pick (ed64ee20) |
| 7.6 | giant-hyena | already H3, unchanged | GM's pick (ed64ee20) |
| 7.7 | giant-lizard | already H3, unchanged | GM's pick (ed64ee20) |
| 7.8 | giant-octopus | already H3, unchanged | GM's pick (ed64ee20) |
| 7.9 | giant-owl | already H3, unchanged | GM's pick (ed64ee20) |
| 7.10 | giant-rat | already H3, unchanged | GM's pick (ed64ee20) |
| 7.11 | giant-scorpion | already H3, unchanged | GM's pick (ed64ee20) |
| 7.12 | giant-seahorse | already H3, unchanged | GM's pick (ed64ee20); second look: H3 is a small framed card |
| 7.13 | giant-shark | already H3, unchanged | GM's pick (ed64ee20) |
| 7.14 | giant-spider | already H3, unchanged | GM's pick (ed64ee20) |
| 7.15 | giant-toad | already H3, unchanged | GM's pick (ed64ee20) |
| 7.16 | giant-venomous-snake | already H3, unchanged | GM's pick (ed64ee20) |
| 7.17 | giant-vulture | already H3, unchanged | GM's pick (ed64ee20) |
| 7.18 | giant-wasp | already H3, unchanged | GM's pick (ed64ee20) |
| 7.19 | giant-weasel | already H3, unchanged | GM's pick (ed64ee20) |
| 7.20 | giant-wolf-spider | already H3, unchanged | GM's pick (ed64ee20) |
| 8.1 | gibbering-mouther | already H3, unchanged | GM's pick (ed64ee20) |
| 8.2 | glabrezu | already H3, unchanged | GM's pick (ed64ee20) |
| 8.3 | gladiator | already H3, unchanged | GM's pick (ed64ee20) |
| 8.4 | gnoll-warrior | already H3, unchanged | GM's pick (ed64ee20) |
| 8.5 | goat | already H3, unchanged | GM's pick (ed64ee20); second look: H3 has a white frame |
| 8.6 | goblin-boss | already H3, unchanged | GM's pick (ed64ee20) |
| 8.7 | goblin-minion | already H3, unchanged | GM's pick (ed64ee20) |
| 8.8 | goblin-warrior | already H3, unchanged | GM's pick (ed64ee20) |
| 8.9 | gold-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 8.10 | gorgon | already H3, unchanged | GM's pick (ed64ee20) |
| 8.11 | gray-ooze | already H3, unchanged | GM's pick (ed64ee20) |
| 8.12 | green-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 8.13 | green-hag | already H3, unchanged | GM's pick (ed64ee20) |
| 8.14 | grick | already H3, unchanged | GM's pick (ed64ee20) |
| 8.15 | griffon | already H3, unchanged | GM's pick (ed64ee20) |
| 8.16 | grimlock | already H3, unchanged | GM's pick (ed64ee20) |
| 8.17 | guard-captain | already H3, unchanged | GM's pick (ed64ee20) |
| 8.18 | guard | already H3, unchanged | GM's pick (ed64ee20) |
| 8.19 | guardian-naga | already H3, unchanged | GM's pick (ed64ee20) |
| 8.20 | half-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 9.1 | hawk | already H3, unchanged | GM's pick (ed64ee20); second look: H3 shows a cat-like beast |
| 9.2 | hell-hound | already H3, unchanged | GM's pick (ed64ee20) |
| 9.3 | hezrou | already H3, unchanged | GM's pick (ed64ee20) |
| 9.4 | hill-giant | already H3, unchanged | GM's pick (ed64ee20) |
| 9.5 | hippogriff | already H3, unchanged | GM's pick (ed64ee20) |
| 9.6 | hippopotamus | already H3, unchanged | GM's pick (ed64ee20) |
| 9.7 | hobgoblin-captain | already H3, unchanged | GM's pick (ed64ee20) |
| 9.8 | hobgoblin-warrior | already H3, unchanged | GM's pick (ed64ee20) |
| 9.9 | homunculus | already H3, unchanged | GM's pick (ed64ee20) |
| 9.10 | horned-devil | already H3, unchanged | GM's pick (ed64ee20) |
| 9.11 | hunter-shark | already H3, unchanged | GM's pick (ed64ee20) |
| 9.12 | hydra | already H3, unchanged | GM's pick (ed64ee20) |
| 9.13 | hyena | already H3, unchanged | GM's pick (ed64ee20) |
| 9.14 | ice-devil | already H3, unchanged | GM's pick (ed64ee20); second look: H3 has dark side bars |
| 9.15 | ice-mephit | already H3, unchanged | GM's pick (ed64ee20) |
| 9.16 | imp | already H3, unchanged | GM's pick (ed64ee20) |
| 9.17 | incubus | already H3, unchanged | GM's pick (ed64ee20) |
| 9.18 | invisible-stalker | already H3, unchanged | GM's pick (ed64ee20) |
| 9.19 | iron-golem | already H3, unchanged | GM's pick (ed64ee20) |
| 9.20 | jackal | already H3, unchanged | GM's pick (ed64ee20) |
| 10.1 | killer-whale | already H3, unchanged | GM's pick (ed64ee20) |
| 10.2 | knight | already H3, unchanged | GM's pick (ed64ee20) |
| 10.3 | kobold-warrior | already H3, unchanged | GM's pick (ed64ee20) |
| 10.4 | kraken | already H3, unchanged | GM's pick (ed64ee20) |
| 10.5 | lamia | already H3, unchanged | GM's pick (ed64ee20) |
| 10.6 | lemure | already H3, unchanged | GM's pick (ed64ee20) |
| 10.7 | lich | already H3, unchanged | GM's pick (ed64ee20) |
| 10.8 | lion | already H3, unchanged | GM's pick (ed64ee20) |
| 10.9 | lizard | already H3, unchanged | GM's pick (ed64ee20) |
| 10.10 | mage | already H3, unchanged | GM's pick (ed64ee20) |
| 10.11 | magma-mephit | already H3, unchanged | GM's pick (ed64ee20) |
| 10.12 | magmin | already H3, unchanged | GM's pick (ed64ee20) |
| 10.13 | mammoth | already H3, unchanged | GM's pick (ed64ee20) |
| 10.14 | manticore | already H3, unchanged | GM's pick (ed64ee20) |
| 10.15 | marilith | already H3, unchanged | GM's pick (ed64ee20) |
| 10.16 | mastiff | already H3, unchanged | GM's pick (ed64ee20) |
| 10.17 | medusa | already H3, unchanged | GM's pick (ed64ee20) |
| 10.18 | merfolk-skirmisher | already H3, unchanged | GM's pick (ed64ee20) |
| 10.19 | merrow | already H3, unchanged | GM's pick (ed64ee20) |
| 10.20 | mimic | already H3, unchanged | GM's pick (ed64ee20) |
| 11.1 | minotaur-of-baphomet | already H3, unchanged | GM's pick (ed64ee20) |
| 11.2 | minotaur-skeleton | already H3, unchanged | GM's pick (ed64ee20) |
| 11.3 | mule | already H3, unchanged | GM's pick (ed64ee20) |
| 11.4 | mummy-lord | already H3, unchanged | GM's pick (ed64ee20) |
| 11.5 | mummy | already H3, unchanged | GM's pick (ed64ee20) |
| 11.6 | nalfeshnee | already H3, unchanged | GM's pick (ed64ee20) |
| 11.7 | night-hag | already H3, unchanged | GM's pick (ed64ee20) |
| 11.8 | nightmare | already H3, unchanged | GM's pick (ed64ee20) |
| 11.9 | noble | already H3, unchanged | GM's pick (ed64ee20) |
| 11.10 | ochre-jelly | already H3, unchanged | GM's pick (ed64ee20) |
| 11.11 | octopus | already H3, unchanged | GM's pick (ed64ee20) |
| 11.12 | ogre-zombie | already H3, unchanged | GM's pick (ed64ee20) |
| 11.13 | ogre | already H3, unchanged | GM's pick (ed64ee20) |
| 11.14 | oni | already H3, unchanged | GM's pick (ed64ee20) |
| 11.15 | otyugh | already H3, unchanged | GM's pick (ed64ee20) |
| 11.16 | owl | already H3, unchanged | GM's pick (ed64ee20) |
| 11.17 | owlbear | already H3, unchanged | GM's pick (ed64ee20) |
| 11.18 | panther | already H3, unchanged | GM's pick (ed64ee20) |
| 11.19 | pegasus | already H3, unchanged | GM's pick (ed64ee20) |
| 11.20 | phase-spider | already H3, unchanged | GM's pick (ed64ee20) |
| 12.1 | piranha | already H3, unchanged | GM's pick (ed64ee20); second look: H3 is a lizard-like creature |
| 12.2 | pirate-captain | already H3, unchanged | GM's pick (ed64ee20) |
| 12.3 | pirate | already H3, unchanged | GM's pick (ed64ee20) |
| 12.4 | pit-fiend | already H3, unchanged | GM's pick (ed64ee20) |
| 12.5 | planetar | already H3, unchanged | GM's pick (ed64ee20) |
| 12.6 | plesiosaurus | already H3, unchanged | GM's pick (ed64ee20) |
| 12.7 | polar-bear | already H3, unchanged | GM's pick (ed64ee20) |
| 12.8 | pony | already H3, unchanged | GM's pick (ed64ee20) |
| 12.9 | priest-acolyte | already H3, unchanged | GM's pick (ed64ee20) |
| 12.10 | priest | already H3, unchanged | GM's pick (ed64ee20) |
| 12.11 | pseudodragon | already H3, unchanged | GM's pick (ed64ee20) |
| 12.12 | pteranodon | already H3, unchanged | GM's pick (ed64ee20) |
| 12.13 | purple-worm | already H3, unchanged | GM's pick (ed64ee20) |
| 12.14 | quasit | already H3, unchanged | GM's pick (ed64ee20) |
| 12.15 | rakshasa | already H3, unchanged | GM's pick (ed64ee20) |
| 12.16 | rat | already H3, unchanged | GM's pick (ed64ee20) |
| 12.17 | raven | already H3, unchanged | GM's pick (ed64ee20); second look: H3 shows a furry cat-like beast |
| 12.18 | red-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20); second look: H3 has dark side bars |
| 12.19 | reef-shark | already H3, unchanged | GM's pick (ed64ee20) |
| 12.20 | remorhaz | already H3, unchanged | GM's pick (ed64ee20) |
| 13.1 | rhinoceros | already H3, unchanged | GM's pick (ed64ee20) |
| 13.2 | riding-horse | already H3, unchanged | GM's pick (ed64ee20) |
| 13.3 | roc | already H3, unchanged | GM's pick (ed64ee20) |
| 13.4 | roper | already H3, unchanged | GM's pick (ed64ee20) |
| 13.5 | rust-monster | already H3, unchanged | GM's pick (ed64ee20) |
| 13.6 | saber-toothed-tiger | already H3, unchanged | GM's pick (ed64ee20) |
| 13.7 | sahuagin-warrior | already H3, unchanged | GM's pick (ed64ee20) |
| 13.8 | salamander | already H3, unchanged | GM's pick (ed64ee20) |
| 13.9 | satyr | already H3, unchanged | GM's pick (ed64ee20) |
| 13.10 | scorpion | already H3, unchanged | GM's pick (ed64ee20) |
| 13.11 | scout | already H3, unchanged | GM's pick (ed64ee20) |
| 13.12 | sea-hag | already H3, unchanged | GM's pick (ed64ee20) |
| 13.13 | seahorse | already H3, unchanged | GM's pick (ed64ee20) |
| 13.14 | shadow | already H3, unchanged | GM's pick (ed64ee20) |
| 13.15 | shambling-mound | already H3, unchanged | GM's pick (ed64ee20) |
| 13.16 | shield-guardian | already H3, unchanged | GM's pick (ed64ee20) |
| 13.17 | shrieker-fungus | already H3, unchanged | GM's pick (ed64ee20) |
| 13.18 | silver-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 13.19 | skeleton | already H3, unchanged | GM's pick (ed64ee20) |
| 13.20 | solar | already H3, unchanged | GM's pick (ed64ee20) |
| 14.1 | specter | already H3, unchanged | GM's pick (ed64ee20) |
| 14.2 | sphinx-of-lore | already H3, unchanged | GM's pick (ed64ee20) |
| 14.3 | sphinx-of-valor | already H3, unchanged | GM's pick (ed64ee20) |
| 14.4 | spider | already H3, unchanged | GM's pick (ed64ee20) |
| 14.5 | spirit-naga | already H3, unchanged | GM's pick (ed64ee20) |
| 14.6 | sprite | already H3, unchanged | GM's pick (ed64ee20) |
| 14.7 | spy | already H3, unchanged | GM's pick (ed64ee20) |
| 14.8 | steam-mephit | already H3, unchanged | GM's pick (ed64ee20) |
| 14.9 | stirge | already H3, unchanged | GM's pick (ed64ee20) |
| 14.10 | stone-giant | already H3, unchanged | GM's pick (ed64ee20) |
| 14.11 | stone-golem | already H3, unchanged | GM's pick (ed64ee20) |
| 14.12 | storm-giant | already H3, unchanged | GM's pick (ed64ee20) |
| 14.13 | succubus | already H3, unchanged | GM's pick (ed64ee20) |
| 14.14 | swarm-of-bats | already H3, unchanged | GM's pick (ed64ee20); second look: H3 is one bat-man |
| 14.15 | swarm-of-crawling-claws | already H3, unchanged | GM's pick (ed64ee20); second look: H3 is a crawling zombie, not hands |
| 14.16 | swarm-of-insects | already H3, unchanged | GM's pick (ed64ee20) |
| 14.17 | swarm-of-piranhas | already H3, unchanged | GM's pick (ed64ee20) |
| 14.18 | swarm-of-rats | already H3, unchanged | GM's pick (ed64ee20) |
| 14.19 | swarm-of-ravens | already H3, unchanged | GM's pick (ed64ee20) |
| 14.20 | swarm-of-venomous-snakes | already H3, unchanged | GM's pick (ed64ee20) |
| 15.1 | tarrasque | already H3, unchanged | GM's pick (ed64ee20) |
| 15.2 | tiger | already H3, unchanged | GM's pick (ed64ee20) |
| 15.3 | tough-boss | already H3, unchanged | GM's pick (ed64ee20) |
| 15.4 | tough | already H3, unchanged | GM's pick (ed64ee20) |
| 15.5 | treant | already H3, unchanged | GM's pick (ed64ee20) |
| 15.6 | triceratops | already H3, unchanged | GM's pick (ed64ee20) |
| 15.7 | troll-limb | already H3, unchanged | GM's pick (ed64ee20) |
| 15.8 | troll | already H3, unchanged | GM's pick (ed64ee20) |
| 15.9 | tyrannosaurus-rex | already H3, unchanged | GM's pick (ed64ee20) |
| 15.10 | unicorn | already H3, unchanged | GM's pick (ed64ee20) |
| 15.11 | vampire-familiar | already H3, unchanged | GM's pick (ed64ee20) |
| 15.12 | vampire-spawn | already H3, unchanged | GM's pick (ed64ee20) |
| 15.13 | vampire | already H3, unchanged | GM's pick (ed64ee20) |
| 15.14 | venomous-snake | already H3, unchanged | GM's pick (ed64ee20) |
| 15.15 | violet-fungus | already H3, unchanged | GM's pick (ed64ee20) |
| 15.16 | vrock | already H3, unchanged | GM's pick (ed64ee20) |
| 15.17 | vulture | already H3, unchanged | GM's pick (ed64ee20) |
| 15.18 | warhorse-skeleton | already H3, unchanged | GM's pick (ed64ee20) |
| 15.19 | warhorse | already H3, unchanged | GM's pick (ed64ee20) |
| 15.20 | warrior-infantry | already H3, unchanged | GM's pick (ed64ee20) |
| 16.1 | warrior-veteran | already H3, unchanged | GM's pick (ed64ee20) |
| 16.2 | water-elemental | already H3, unchanged | GM's pick (ed64ee20) |
| 16.3 | weasel | already H3, unchanged | GM's pick (ed64ee20) |
| 16.4 | werebear | already H3, unchanged | GM's pick (ed64ee20) |
| 16.5 | wereboar | already H3, unchanged | GM's pick (ed64ee20) |
| 16.6 | wererat | already H3, unchanged | GM's pick (ed64ee20) |
| 16.7 | weretiger | already H3, unchanged | GM's pick (ed64ee20) |
| 16.8 | werewolf | already H3, unchanged | GM's pick (ed64ee20) |
| 16.9 | white-dragon-wyrmling | already H3, unchanged | GM's pick (ed64ee20) |
| 16.10 | wight | already H3, unchanged | GM's pick (ed64ee20) |
| 16.11 | will-o-wisp | already H3, unchanged | GM's pick (ed64ee20); second look: H3 shows a creature holding an orb |
| 16.12 | winter-wolf | already H3, unchanged | GM's pick (ed64ee20) |
| 16.13 | wolf | already H3, unchanged | GM's pick (ed64ee20) |
| 16.14 | worg | already H3, unchanged | GM's pick (ed64ee20) |
| 16.15 | wraith | already H3, unchanged | GM's pick (ed64ee20) |
| 16.16 | wyvern | already H3, unchanged | GM's pick (ed64ee20) |
| 16.17 | xorn | already H3, unchanged | GM's pick (ed64ee20); second look: H3 has a letter-like T on it |
| 16.18 | young-black-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 16.19 | young-blue-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 16.20 | young-brass-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 17.1 | young-bronze-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 17.2 | young-copper-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 17.3 | young-gold-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 17.4 | young-green-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 17.5 | young-red-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 17.6 | young-silver-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 17.7 | young-white-dragon | already H3, unchanged | GM's pick (ed64ee20) |
| 17.8 | zombie | already H3, unchanged | GM's pick (ed64ee20) |
