---
name: sound-pack
description: Make a sound pack for Maelstrom VTT (MVTT), or check one: gather or make sounds you may share, encode them, put them in the folders MVTT listens for (weapons, spells, creatures, doors, traps, effects, ambience, music, voices), build one .kpack, and test that MVTT reads and plays it. Use whenever a user wants sounds, music or ambience for MVTT, a sound pack made or fixed, or asks where sounds go.
---

# Making a sound pack for Maelstrom VTT

You are an AI agent (or a curious GM). This file is everything you need to make
a sound pack that a GM drops into one folder and Maelstrom VTT (MVTT) plays at
once. Everything here is taken from the code that reads the pack:
`electron/sounds.cjs` (the library), `electron/soundCatalog.cjs` (the folders
MVTT listens for), `electron/soundTriggers.cjs` (what plays them),
`electron/soundPackMaker.cjs` (the in-app maker) and
`scripts/build-sound-packs.mjs` (the build script). If an older doc disagrees,
this file and the code win.

MVTT was called Maelstrom VTT. The GM's folder is still `Documents/Maelstrom VTT`,
the app's data folder is still `kraken-vtt`, and the agent tools are still named
`kraken_*`.

Contents: 1 What you make · 2 Where sounds may come from · 3 Formats and
encoding · 4 The folders MVTT listens for · 5 Names and the manifest · 6 Which
sound wins · 7 Building the pack · 8 Installing it · 9 What MVTT does with it ·
10 Testing it · 11 Mistakes to avoid · 12 Worked example · 13 Checklist

## 1. What you make

**One file: `<Name>.kpack`.** It is a zip file that holds:

- `kraken-pack.json` at the top, with `"kind": "sound-pack"` (section 5);
- audio files at `<kind>/<folder>/<file>`, for example
  `sfx/Weapons/Sword/Hit/sword-hit-1.mp3` or `ambience/Cave/cave-drips.ogg`.

The GM drops the file into `Documents/Maelstrom VTT/Sound Packs`. MVTT reads it
where it lies. Nothing is unpacked. Its sounds appear in the **Sound** window
and play from the chat, the map and the GM's buttons.

A folder of loose sound files is not a pack. Build the `.kpack` (section 7).

## 2. Where sounds may come from

A pack is meant to be shared. Put in it only sounds you may give away.

Use:

1. **Your own recordings** (foley, your voice, your instruments).
2. **CC0 / public domain** sounds. Keep the page you got each one from.
3. **CC-BY** sounds. You must credit the author (below).
4. **Generated** sounds (an AI sound, voice or music tool), when that tool's
   terms let you use and share what it makes. Note the tool and the date.
5. Sounds the user made or owns and says you may use.

Never use: audio taken from video games, films, TV, streaming services,
commercial sound libraries or albums; "non-commercial" or "no derivatives"
sounds in a pack you will sell or change; anything whose source and licence you
cannot name.

**Keep a credits file.** Write `CREDITS.txt` (or `CREDITS.md`) with one line per
sound that is not your own: the sound's path in the pack, the title, the
author, the licence and the source URL. It goes **inside the pack, at its
top** (next to `kraken-pack.json`):

- `build-sound-packs.mjs` takes `CREDITS.txt` (or `CREDITS.md`) from the top of
  the source folder;
- the in-app maker takes it from its **Credits** box (or `kraken_sound_pack_maker`
  `set` `credits`), or a `CREDITS.txt` dropped into the top of its draft folder;
- by hand (section 7C), put it at the top of the zip.

MVTT shows it as plain text in the Sound window's **Packs** tab (and
`kraken_sound` action `packs` gives it as `credits`; at most 20,000
characters are read). Also put the author in the manifest's `author`
(`--author`, or **Made by**).

## 3. Formats and encoding

**Extensions MVTT reads** (`AUDIO` in `electron/sounds.cjs`): `.mp3`, `.ogg`,
`.oga`, `.opus`, `.wav`, `.m4a`, `.webm`, `.flac`. Any other file is skipped.
The extension decides the type, so it must be true to the file's contents.

**Who decodes the sound.** Every seat plays sounds in its own browser: the GM's
app (a current Chromium) and each player's browser. So the format must play in
the players' browsers too. `.mp3` and `.m4a` play everywhere. `.ogg`, `.opus`,
`.webm` and `.flac` play in current Chrome, Edge and Firefox; if a player on an
older Apple device hears nothing, use `.mp3` or `.m4a`.

**How each kind plays** (`src/sound/soundEngine.ts`):

- **Sound effects, voices, ambience and sounds placed on the map** are fetched
  whole and decoded into memory (Web Audio). Ambience and map sounds loop
  sample-exactly. Keep these short: a decoded minute of stereo audio is about
  20 MB of memory on every seat.
- **Music** streams (an audio element). A folder of music plays as a playlist,
  shuffled or in order, and the next track cross-fades in over the last 4
  seconds.
- Ambience and music loop; sound effects, voices and chat triggers play once.

**MVTT does not change the level of a sound.** There is no loudness
normalising, so make the files even yourself. These are recommendations, not
rules in the code:

| Kind | Format | Length (MVTT's own catalog) | Loudness |
|---|---|---|---|
| Weapon, impact, spell, creature, body, door sounds | `.mp3`, 44.1 kHz, 128-192 kbps (MVTT's own packs use 128 kbps) | 1.5 to 3 s | about -16 LUFS, peaks below -1 dBTP |
| Other effects, voices (`oneshots`) | `.mp3` as above | 2 to 3 s; a voice is one line | about -16 LUFS |
| Ambience loops | `.ogg` (Vorbis) or `.mp3`; `.wav`/`.flac` only for short loops | 20 s or more (the catalog makes 22 s); under 3 minutes | about -24 LUFS, so it sits under speech |
| Music | `.mp3` or `.m4a`, 44.1 kHz, 160-256 kbps | 90 s or more | about -18 LUFS |

**Effects:** cut the silence at the start (a chat trigger plays the moment the
roll lands) and keep weapon and impact sounds free of voices (no grunts or
screams; the body sounds do those).

**Seamless loops:** the end must flow into the start. Make the loop with a
crossfade in an editor (overlap the tail onto the head), cut at zero crossings,
and do not fade in or out. MP3 encoders can add a few milliseconds of silence at
each end, which some browsers keep as a tick at the loop point; if you hear one,
encode that loop as `.ogg` instead.

Example commands with ffmpeg (any tool that does the same is fine):

    # an effect: trim leading silence, even loudness, 44.1 kHz mp3
    ffmpeg -i in.wav -af "silenceremove=start_periods=1:start_threshold=-50dB,loudnorm=I=-16:TP=-1.5:LRA=11" -ar 44100 -b:a 160k out.mp3

    # an ambience loop: quieter, Ogg Vorbis
    ffmpeg -i loop.wav -af "loudnorm=I=-24:TP=-2:LRA=11" -ar 44100 -c:a libvorbis -q:a 5 loop.ogg

**Size limits in the code:**

- a pack is at most 4 GB (the reader has no zip64);
- the whole library (app, packs and the GM's own files) indexes at most 20,000
  sounds, and so does the in-app maker's draft;
- a single sound the GM adds by hand (Sound window, Add sounds) is at most
  200 MB.

## 4. The folders MVTT listens for

The first part of every path is one of **four kinds**, spelled exactly so, in
lower case:

| Kind | Sound window tab | What it is |
|---|---|---|
| `sfx` | Sound effects | Effects, including every chat-trigger, door and trap sound. Play once. |
| `ambience` | Ambience | Loops under the game. Several can play at once. |
| `music` | Music | Music. A folder plays as a playlist. |
| `oneshots` | Voices | Spoken lines (a guard's "Halt!"). Play once. |

Anything outside these four is skipped. A file straight in a kind folder
(`music/theme.mp3`) is read but has no folder; always use at least one folder.

**A folder is a group.** Playing a folder picks one of its sounds at random,
so five files in `sfx/Weapons/Axe/Hit/` are five different axe hits. Asking
for a folder also picks from the folders inside it.

**The full list** of 349 folders MVTT listens for, with what goes in each,
what plays it and how many sounds to aim for, is generated from the code into
[`docs/sound-folders.md`](../../docs/sound-folders.md). The running app gives
the same list with the count each folder has now: `kraken_sound` action
`folders`. The families:

| Folders | What plays them |
|---|---|
| `sfx/Weapons/<Weapon>/Attack`, `Hit`, `Crit`, `Fumble` (Sword, Greatsword, Axe, Bow, Blaster, Laser and more) | Chat triggers: the attack roll plays Attack, the damage roll Hit, a natural 20 Crit, a natural 1 Fumble. The weapon is found from words in the roll's name ("Longsword" is a Sword). |
| `sfx/Weapons/Shield/Block`, `Bash` | The GM, or a quick slot |
| `sfx/Impacts/Plate`, `Chain`, `Leather`, `Cloth`, `Flesh` | After a weapon's damage lands, by what the target wears (no armour: Cloth for a character, Flesh for a creature). Energy weapons and spells make no impact. |
| `sfx/Spells/<Element>/Cast`, `Hit`, `Crit`, `Fumble` (Fire, Ice, Lightning, Thunder, Acid, Poison, Holy, Necrotic, Psychic, Nature, Force, Arcane) | Chat triggers: `Cast` on a spell's attack or cast, `Hit` on its damage, `Crit` on its attack's natural 20 and `Fumble` on a natural 1 (the spell's element is found from words in its name; a weapon's crit comes first, so a "Light Crossbow" stays a crossbow). `Arcane` is a spell with no element word: on an attack or damage its name must say spell, cantrip, orb, chromatic, mystic, sorcery or arcana. |
| `sfx/Monsters/<Name>/Attack`, `Hurt`, `Death` and `sfx/Animals/<Name>/...` | A creature's natural attack (bite, claws...) plays its Attack; a creature killed plays its Death. `Hurt` plays from a default trigger, for the creatures in the catalog only, on a damage roll whose name names the creature when no weapon or spell word in it matched first. |
| `sfx/Body/Wounded`, `Badly Wounded`, `Dying`, `Death`, `Unconscious`, `Heal`, `Bandage`, `Potion`, `Resurrect`, `Stabilised` | Chat triggers on wound lines, healing and words in chat |
| `sfx/Doors/<Plain, Wood, Metal, Rusty, Oiled, Grate>/Open`, `Close` | A door on the map opened or closed, by the door's kind (set in the map editor). A kind with no sounds uses `Plain`. |
| `sfx/Effects/Traps/Sprung`, `Click`, `Spikes`, `Darts`, `Pit`, `Boulder` | A trap or pit sprung on the map, heard by every seat |
| `sfx/Effects/...` (Treasure, Magic, Crowd, Bell, War Horn, Lever, Secret Door and more) | The GM, or a quick slot |
| `ambience/<Place>` (Cave, Dungeon, Tavern, Forest at Night, Rain and 35 more) | The GM, a scene's sound, a sound placed on the map |
| `music/<Mood>` (Exploration, Tavern, Battle, Boss Battle, Dungeon, Mystery, Sad, Victory) | The GM, a scene's sound |
| `oneshots/<Speaker>` (Guard, Innkeeper, Merchant, Villain, Goblin, Party and more) | The GM, or a quick slot |

**The table's own sounds** ship with the app: `sfx/Effects/Critical Hit`,
`Fumble`, `Roll Initiative`, `Saving Throw`, `Surprise`, `Level Up` and `Turn`.
A pack may add more variations to them. `sfx/Effects/Turn` is special: MVTT
plays two exact files, `sfx/Effects/Turn/turn-chime.mp3` (and
`turn-console.mp3` in science fiction games). To replace the turn sound, use
those exact names, as `.mp3`.

**Folders of your own.** The library and the build script accept any folder
under the four kinds, and the GM can play them by hand. What else happens:

- a new `ambience/...`, `music/...`, `oneshots/...` or `sfx/Effects/...`
  folder is played by the GM (Sound window, quick slots, `/play`, scene sound,
  map sounds);
- a **new creature** needs only `sfx/Monsters/<Name>/Attack` (and `Death`):
  MVTT finds a creature's folder from its name ("Banshee 2" uses
  `sfx/Monsters/Banshee`), so its natural attacks and its death play with no
  setup. Its `Hurt` plays only if a trigger points at it;
- a **new weapon or spell** folder plays from the chat only if a trigger
  points at it: the pack's own (below), or one the GM adds in the Sound
  window's **Chat triggers** tab (**Add a trigger**; `kraken_sound` action
  `triggers` with `add: { name, on, match, result, sound }`). There the GM
  also switches triggers on and off, changes a trigger's sound folder and
  resets them to the defaults.

**A pack's own triggers.** Put `triggers.json` at the pack's top: a list of
rules as the Chat triggers tab has them,

```json
[
  { "id": "raygun-hit", "name": "Raygun", "on": "damage", "match": "raygun|ray gun", "result": "any", "sound": "sfx/Weapons/Raygun/Hit" },
  { "id": "raygun-crit", "name": "Raygun", "on": "attack", "match": "raygun|ray gun", "result": "crit", "sound": "sfx/Weapons/Raygun/Crit" }
]
```

- `on`: attack, damage, cast, save, heal, init, roll or text (a pack has no
  `door` rule; those are dropped); `result`: any, crit, fumble, success,
  failure; `match`: a regular expression, case aside ("" fits any line of that
  kind); `sound`: a folder (or one sound's id).
- `build-sound-packs.mjs` takes `triggers.json` from the top of the source
  folder and stops if it is not a list; the in-app maker takes it from
  `kraken_sound_pack_maker` `set` `triggers` (or a `triggers.json` in the top
  of its draft folder). At most 200 rules a pack.
- MVTT reads them where the pack lies: a pack taken out takes its rules with
  it. They are tried **before** the GM's own (the defaults end in rules that
  fit any attack or damage), so keep `match` narrow.
- The GM sees them in **Chat triggers > From sound packs** and switches each
  on or off (`kraken_sound` action `triggers` with `pack: { id, enabled }`; the
  ids are `pack:<pack id>:<rule id>`, listed as `packTriggers`). The switch is
  kept with the campaign.

## 5. Names and the manifest

**Sound ids are paths.** A sound's id is its path inside the pack, with forward
slashes: `sfx/Doors/Rusty/Open/rusty-open-1.mp3`. Ids are case-sensitive, so
`sfx/weapons/sword/hit` is not `sfx/Weapons/Sword/Hit`. Copy folder names from
`docs/sound-folders.md` exactly.

**File names.** Use letters, digits, spaces and `. ( ) & ' - _` only (the
in-app maker turns anything else into `_`). The name shown is the file name
without its extension, with `-` and `_` turned into spaces: `rusty-open-1.mp3`
shows as "rusty open 1". Number variations: `-1`, `-2`, `-3`. Keep paths at
most six folders deep.

**There is no per-sound metadata file.** The folder says what a sound is for.
The only metadata is the pack's manifest, `kraken-pack.json`:

```json
{
  "format": "kraken-pack",
  "kind": "sound-pack",
  "id": "haunted-keep",
  "name": "Haunted Keep",
  "title": "Haunted Keep",
  "blurb": "Rusty doors, a banshee, whispers, a loop, a theme and a steward. Credits: CREDITS.txt",
  "author": "<you>",
  "made": "2026-12-04T12:00:00.000Z",
  "sounds": 9,
  "groups": { "sfx/Doors/Rusty/Open": 2, "sfx/Doors/Rusty/Close": 1, "ambience/Haunted Keep": 1 }
}
```

(`groups` is shortened here.) MVTT needs only `"kind": "sound-pack"`; a `.kpack` whose manifest says another
kind, or has no manifest, is not read as a sound pack. The other fields are
shown in the packs list (`kraken_sound` action `packs`) and are written for you
by both builders (`build-sound-packs.mjs` `--author`, the in-app maker's **Made by**).
A pack may also hold `CREDITS.txt` (or `CREDITS.md`, section 2) and
`triggers.json` (section 4) at its top.

## 6. Which sound wins

MVTT reads three places, in this order. A sound with the **same id** in a later
place replaces the earlier one:

1. the app's own sounds (the table's own, section 4);
2. the sound packs in `Documents/Maelstrom VTT/Sound Packs`, in file-name order
   (two packs with the same id: the file name that sorts last wins);
3. the GM's own loose sounds in the app's data folder, `assets/sounds`
   (Windows `%APPDATA%\kraken-vtt\assets\sounds`, Linux
   `~/.config/kraken-vtt/assets/sounds`; the Sound window's **Sounds folder**
   button opens it).

A sound with a **different file name** in the same folder does not replace
anything: it joins that folder's random choice. To replace the app's crits, use
the app's file names; to add to them, use new names.

## 7. Building the pack

### A. In the app: the Sound window's Make a pack (best for a GM)

1. Open **Sound** (the GM's), tab **Make a pack**. It lists every folder MVTT
   listens for, by section: Music, Ambience, Sound effects, Chat triggers,
   Voices.
2. Drop sound files on a folder, or press its **+** to open that folder on disk
   (`Documents/Maelstrom VTT/Sound Packs/Make a pack/<folder>`) and drop them in
   there. A folder of your own may be made under `music/`, `ambience/`,
   `oneshots/` or `sfx/Effects/`; under **Chat triggers**, a new creature's
   (`Monsters/<Name>/Attack`, `Hurt` or `Death`; `Animals` the same) or a new
   weapon's (`Weapons/<Name>/Attack`, `Hit`, `Crit` or `Fumble`). Any other
   folder is refused.
3. Fill in **Pack name**, **Made by**, **What is in it** (the blurb) and
   **Credits** (section 2).
4. Press **Create pack**. It writes `<Name>.kpack` into `Documents/Maelstrom VTT/Sound Packs`
   and the sounds play at once. It refuses MVTT's own pack names and asks
   before replacing a pack of the same name.
5. The draft folder stays as it is, to change and make again. **Start again**
   (the bin button) empties it.

An agent drives the same draft with `kraken_sound_pack_maker`:

    kraken_sound_pack_maker { action: "categories", search: "door" }
    kraken_sound_pack_maker { action: "add", folder: "sfx/Doors/Rusty/Open", files: ["<path>/rusty-open-1.mp3", "<path>/rusty-open-2.mp3"] }
    kraken_sound_pack_maker { action: "set", name: "Haunted Keep", author: "<you>", blurb: "..." }
    kraken_sound_pack_maker { action: "state" }
    kraken_sound_pack_maker { action: "make" }          # replace: true to overwrite

`add` returns `refused` for files it would not take (wrong extension, empty,
over 200 MB). A folder it does not allow fails the whole call with an error.

### B. From the source code: `scripts/build-sound-packs.mjs` (best for an agent)

Lay out a folder as the pack should be (`<kind>/<folder>/<file>`), then, from a
checkout of the MVTT repository:

    node scripts/build-sound-packs.mjs "<source folder>" "<out folder>" --name "Haunted Keep" --id haunted-keep --blurb "..."

- It writes `<out folder>/Maelstrom-Sounds-<Name>.kpack` (spaces become `-`).
- It takes every audio file under the four kinds, at any depth, plus
  `CREDITS.txt` (or `CREDITS.md`) and `triggers.json` from the source's top,
  and prints what it skipped (stray files) as JSON. `--author` fills the
  manifest's author.
- It refuses MVTT's own names (`Music`, `Ambience`, `SFX`, `Sound Effects`,
  `Chat Triggers`, `Placeholder`, case and dashes aside): such a file would
  take the name of one of MVTT's own downloadable packs, so the start screen
  shows that pack as installed and never downloads it, and copying one over
  the other loses it. `--official` is only for building MVTT's own packs.
- The zip is stored (not compressed), so long music streams from the pack.

### C. By hand, with any zip tool

1. Put `kraken-pack.json` (section 5) at the top of the zip.
2. Add the kind folders so that the paths inside the zip start with `sfx/`,
   `ambience/`, `music/` or `oneshots/` (not with a parent folder).
3. Use **store** (no compression; audio does not compress anyway). A
   compressed entry still plays, but it is unpacked whole into memory instead
   of streamed.
4. Keep it under 4 GB, and name it `<Name>.kpack`.

## 8. Installing it

1. Copy `<Name>.kpack` into `Documents/Maelstrom VTT/Sound Packs`. Only that
   folder's top level is read: not subfolders, and not the `Make a pack` draft
   folder. Or drop the file on **Sound packs (.kpack)** in the **Folders**
   window, which copies it there.
2. MVTT reads the folder again within ten seconds, or at once after
   **Folders > Refresh**. Reopen the Sound window to see the new sounds.
3. To share the pack, send the `.kpack` (its credits are inside it). The other GM
   does steps 1 and 2.

To take a pack out, delete or move its `.kpack`.

## 9. What MVTT does with it

- **Sound window** (the GM's): tabs Voices, Sound effects, Ambience and Music
  show each kind as a folder tree. Each sound can be heard on the GM's screen
  only, or played for the table. Every seat hears it at its own volumes
  (each player has an Everything, per-kind and Mute setting). The **Packs** tab
  lists every pack read: its name, who made it, what is in it, its sound and
  trigger counts and its credits.
- **Chat triggers** tab: the rules that play `sfx/...` folders from chat lines
  (attacks, damage, spells, saves, healing, initiative, words). The first rule
  that fits and whose folder has sounds plays. An empty folder is silent and
  the next rule that fits plays instead (an axe with no `Hit` sounds falls back
  to any melee hit).
- **Map**: doors play `sfx/Doors/<Kind>/Open|Close` (a door may also have its
  own open and close sound); traps play `sfx/Effects/Traps/...`; **Scene
  settings > Sounds on this map** places an ambience or effect sound at a
  point, which each player hears louder near it and muffled through walls.
- **Scene sound**: the loops and music playing now can be kept as a scene's
  own, started whenever that scene opens.
- **Quick slots and links**: drag a sound or folder into a quick slot; a book's
  sound links play a library sound; chat command `/play <folder or id>`.
- **Agent tools**: `kraken_sound` (list, play, ambience, music, triggers,
  scene, packs, folders), `kraken_map_sound` (sounds placed on the map),
  `kraken_sound_pack_maker` (section 7A).

## 10. Testing it

**Without the app** (from a checkout of the repo; proves MVTT's own library
code reads the pack). Save this as `list-pack.cjs` anywhere and run
`node list-pack.cjs "<repo folder>" "<folder with the .kpack>"`:

```js
const path = require("path"), fs = require("fs"), os = require("os");
const [repo, packs] = process.argv.slice(2);
const { createSoundLibrary } = require(path.join(repo, "electron/sounds.cjs"));
const { creatureFolder } = require(path.join(repo, "electron/soundTriggers.cjs"));
const lib = createSoundLibrary({ folder: fs.mkdtempSync(path.join(os.tmpdir(), "snd-")), packs });
console.log(JSON.stringify({ packs: lib.packs().map((p) => ({ file: path.basename(p.file), name: p.name, sounds: p.sounds })), groups: lib.groups() }, null, 1));
console.log("Banshee 2 ->", creatureFolder("Banshee 2", lib)); // a new creature: its folder found by name
```

Every folder you meant to fill must be in `groups`, with the count you put in
it. A pack missing from `packs` has a bad manifest or is not a zip.

**In the running app**, with the GM's MVTT open and its agent tools connected:

1. `kraken_sound { action: "packs" }`: your pack is listed, with its sound
   count.
2. `kraken_sound { action: "folders", search: "Doors/Rusty" }`: each folder
   you filled shows `has` above 0.
3. `kraken_sound { action: "list", kind: "sfx", search: "Rusty" }`: the ids are
   as you meant them.
4. `kraken_sound { action: "play", id: "sfx/Doors/Rusty/Open" }` for an
   effect; `kraken_sound { action: "ambience", do: "add", id: "ambience/Haunted Keep" }`
   for a loop (listen to the loop point for half a minute, then
   `do: "clear"`); `kraken_sound { action: "music", do: "play", id: "music/Haunted Keep" }`
   for music, then `do: "stop"`.
5. For chat-trigger folders: make a roll whose name names the weapon (or
   creature) and check that its sound plays.
6. Join as a player in a second browser and listen: players hear the table's
   sounds through their own browser.

## 11. Mistakes to avoid

- A parent folder inside the zip (`Haunted Keep/sfx/...`): nothing is read.
  Paths must start with the kind.
- `Sfx/`, `SFX/`, `Ambient/`, `effects/`, `voices/`: not kinds. Use `sfx`,
  `ambience`, `music`, `oneshots`.
- `sfx/Weapons/Longsword/Hit`: no trigger listens there. Use the catalog's
  folder (`sfx/Weapons/Sword/Hit`) or add a trigger.
- A pack named like one of MVTT's own (`Maelstrom-Sounds-Music.kpack` and the
  others).
- Loud ambience, quiet effects: MVTT does not even them out.
- A ten-minute ambience loop: it is decoded whole on every seat. Make it music,
  or shorten it.
- Leading silence on an effect: it sounds late.
- Sounds you cannot name the source and licence of.

## 12. Worked example: "Haunted Keep"

The work folder (the source for `build-sound-packs.mjs`):

```
haunted-keep/
  CREDITS.txt                                   (goes in at the pack's top; shown in the Packs tab)
  sfx/Doors/Rusty/Open/rusty-open-1.mp3         a map's rusty doors, opened (two variations)
  sfx/Doors/Rusty/Open/rusty-open-2.mp3
  sfx/Doors/Rusty/Close/rusty-close-1.mp3
  sfx/Monsters/Banshee/Attack/banshee-wail-1.mp3   a new creature: found by name
  sfx/Monsters/Banshee/Death/banshee-death-1.mp3
  sfx/Effects/Haunting/Whisper/whisper-1.mp3    the GM's own effect folder
  ambience/Haunted Keep/wind-in-the-halls.ogg   a 30-second seamless loop, about -24 LUFS
  music/Haunted Keep/the-cold-hall.mp3          a 2-minute theme
  oneshots/Ghostly Steward/leave-this-place.mp3 a spoken line
```

`CREDITS.txt`:

```
sfx/Doors/Rusty/Open/rusty-open-1.mp3 | Rusty gate | <author> | CC0 | <url>
music/Haunted Keep/the-cold-hall.mp3  | The Cold Hall | <you> | own work |
ambience/Haunted Keep/wind-in-the-halls.ogg | generated with <tool>, <date> | terms allow sharing |
```

Build, check, install:

    node scripts/build-sound-packs.mjs "<work>/haunted-keep" "<work>/out" --name "Haunted Keep" --id haunted-keep --author "<you>" --blurb "Rusty doors, a banshee, whispers, a loop, a theme and a steward."
    node list-pack.cjs "<repo folder>" "<work>/out"
    copy "<work>/out/Maelstrom-Sounds-Haunted-Keep.kpack" into Documents/Maelstrom VTT/Sound Packs

What then happens in MVTT: a door set to **Rusty** in the map editor creaks
with one of the two openings; a creature called "Banshee 2" wails when it
attacks with a natural attack and plays its death when killed; the GM finds
**Haunting > Whisper** in Sound effects, **Haunted Keep** in Ambience and
Music, and **Ghostly Steward** in Voices.

## 13. Checklist

- [ ] Every sound is your own, CC0, CC-BY (credited), or generated with terms
      that allow sharing; `CREDITS.txt`, inside the pack at its top, lists
      every sound that is not your own.
- [ ] Every file is `.mp3`, `.ogg`, `.oga`, `.opus`, `.wav`, `.m4a`, `.webm` or
      `.flac`, and its extension is true.
- [ ] Every path starts with `sfx/`, `ambience/`, `music/` or `oneshots/` and
      has at least one folder; folder names match `docs/sound-folders.md`
      exactly (case too), or are your own and you know who plays them
      (section 4).
- [ ] Effects start at once and are 1.5 to 3 seconds; weapon and impact sounds
      have no voices.
- [ ] Loops are seamless, 20 seconds to 3 minutes, and quieter than effects.
- [ ] Loudness is even across the pack (no normalising in MVTT).
- [ ] `kraken-pack.json` is at the top of the zip with `"kind": "sound-pack"`;
      `name`, `author` and `blurb` are filled in.
- [ ] The file is `<Name>.kpack`, stored (not compressed), under 4 GB, and not
      named like one of MVTT's own packs.
- [ ] `list-pack.cjs` (or `kraken_sound` action `packs` and `folders`) shows
      every folder with the count you meant.
- [ ] You heard at least one effect, the loop point of each ambience and the
      start of each music track in MVTT.
