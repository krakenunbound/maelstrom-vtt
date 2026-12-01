// Maelstrom's sound packs: what each holds, its file, and where it downloads from (the sound-packs release, kept apart
// from each version's release so a new version never uploads them again). The installer's Sound packs page, the start
// screen's and kraken_sound_packs offer these; scripts/build-sound-set.mjs makes them; electron/sounds.cjs reads them.

export const SOUND_URL = "https://github.com/krakenunbound/maelstrom-vtt/releases/download/sound-packs";

/** @type {{ id: string, file: string, title: string, blurb: string, mb: number }[]} */
export const SOUND_PACKS = [
  { id: "music", file: "Maelstrom-Sounds-Music.kpack", title: "Music", blurb: "Tavern, dance, exploration, battle and boss themes, bard songs and sea shanties, elven, dwarven, halfling and gnomish tunes, horror and sci-fi", mb: 240 },
  { id: "ambience", file: "Maelstrom-Sounds-Ambience.kpack", title: "Ambience", blurb: "Looping soundscapes for taverns, caves, dungeons, forests, cities, weather, seas and starships", mb: 19 },
  { id: "sfx", file: "Maelstrom-Sounds-SFX.kpack", title: "Sound Effects", blurb: "Doors, traps, treasure, horns, crowds, weather, sci-fi and NPC voices for the GM", mb: 7 },
  { id: "triggers", file: "Maelstrom-Sounds-Chat-Triggers.kpack", title: "Chat Triggers", blurb: "Automatic combat sounds for weapons, armour impacts, spells, wounds and creatures", mb: 18 },
];
