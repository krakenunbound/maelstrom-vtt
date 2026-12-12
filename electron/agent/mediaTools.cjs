const { out, needTable, string, number, object } = require("./toolSupport.cjs");

const TOOLS = [
  {
    name: "kraken_sound",
    description:
      "Sound for the table, from the GM's sounds (assets/sounds: oneshots, sfx, ambience, music; a folder plays one of its sounds at random). Every seat hears it, each at its own volumes. Music and ambience loop automatically; sfx, voices (oneshots) and chat triggers play once and never loop. action list (kind, search: what there is, by folder); play (id or folder, e.g. \"sfx/Effects/Doors/Wooden Door\" or \"sfx/Weapons/Sword/Hit\"); stop (stops one-shots and effects); ambience (add, remove, volume, pause, resume, toggle or clear loops; id, volume 0..1); music (play an id or a folder, pause, resume, toggle, next, stop, volume); triggers (the chat's sound triggers: read them (triggers, the GM's; packTriggers, the sound packs' own from their triggers.json, tried first); set triggers to a list, or \"default\"; add: one new rule, first in the list; pack: { id, enabled } switches a pack's rule on or off); scape (what is playing now); scene (the open scene's own sound, as Syrinscape's moods per map: do keep makes what plays now the scene's, started whenever the scene is opened; clear; play; without do, reads it). packs: the sound packs read (Documents/Maelstrom VTT/Sound Packs: .kpack files of sfx, ambience, music, oneshots; each with its name, author, blurb, sounds, credits (its CREDITS.txt) and how many triggers it carries; the app itself ships only the table's own sounds: crits, fumbles, initiative, saves, surprise, turns, levels). folders (search: part of a folder): every folder Maelstrom listens for, what goes in it, what plays it, how many to make, and how many it has now (has 0: silent until a pack fills it). A weapon's blow that lands also plays sfx/Impacts/<Plate|Chain|Leather|Cloth|Flesh> by what the target wears; a sprung trap plays sfx/Effects/Traps/<Pit|Spikes|Darts|Boulder|Sprung> to every seat. A creature's natural attack (an orc's bite, a wolf's claws) plays its own attack sound from sfx/Monsters or sfx/Animals, and a creature killed its death cry.",
    inputSchema: object({
      action: { type: "string", enum: ["list", "play", "stop", "ambience", "music", "triggers", "scape", "scene", "packs", "folders"] },
      kind: { type: "string", enum: ["oneshots", "sfx", "ambience", "music"] },
      search: string("Part of a name or folder (list)"),
      id: string("A sound's id, or a folder"),
      volume: number("0 to 1"),
      do: { type: "string", enum: ["add", "remove", "volume", "clear", "play", "pause", "resume", "toggle", "next", "stop", "playlist", "keep", "view"], description: "For ambience, music and scene (music playlist: change order and repeat of the folder playing; pause/resume/toggle pauses or resumes music or ambience across the table)" },
      loop: { type: "boolean", description: "Music: loop the track (default true)" },
      order: { type: "string", enum: ["shuffle", "order"], description: "Music from a folder: shuffle (default) or in order by name" },
      repeat: { type: "boolean", description: "Music from a folder: start again after the last track (default true); false stops there" },
      triggers: { description: "A list of { name, on: attack|damage|save|cast|heal|init|roll|text|door, match, result: any|crit|fumble|success|failure, sound, enabled }, or \"default\"" },
      add: { type: "object", description: "triggers: one new rule { name, on, match, result, sound }, put first in the GM's list (the Chat triggers tab's Add)" },
      pack: { type: "object", description: "triggers: a sound pack's own rule switched on or off { id (\"pack:...\", from packTriggers), enabled }" },
    }),
    run(args, ctx) {
      const agent = needTable(ctx);
      const library = agent.sounds();
      const action = args.action ?? "scape";
      if (action === "list") {
        if (!library) return out({ sounds: [], note: "This table has no sound library." });
        const wanted = String(args.search ?? "").toLowerCase();
        const groups = library.groups(args.kind).filter((group) => !wanted || group.id.toLowerCase().includes(wanted));
        return out({ folder: library.folder, groups, sounds: library.list(args.kind).filter((item) => !wanted || item.id.toLowerCase().includes(wanted)).slice(0, 200) });
      }
      if (action === "play") return out({ playing: agent.playSound(String(args.id ?? ""), args.volume) });
      if (action === "stop") {
        return out({ stopped: true, ...(agent.stopSounds ? agent.stopSounds() : {}) });
      }
      if (action === "ambience") return out(agent.ambience(args.do ?? "add", args.id, args.volume));
      if (action === "music") return out(agent.music(args.do ?? "play", args.id, { volume: args.volume, loop: args.loop, order: args.order, repeat: args.repeat }));
      if (action === "triggers") {
        // One rule added (the Chat triggers tab's Add): first in the GM's list, so the defaults' catch-alls do not win over it.
        if (args.add && typeof args.add === "object") {
          const rule = { enabled: true, result: "any", match: "", ...args.add, id: `own-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}` };
          if (!rule.sound || !rule.on) throw new Error("A new trigger needs on (attack, damage, save, cast, heal, init, roll, text) and sound (a folder).");
          agent.setTriggers([rule, ...agent.triggers()]);
        } else if (args.pack && typeof args.pack === "object") agent.setPackTrigger(args.pack.id, args.pack.enabled);
        else if (args.triggers !== undefined) agent.setTriggers(args.triggers);
        return out({ triggers: agent.triggers(), packTriggers: agent.packTriggers?.() ?? [] });
      }
      if (action === "scene") return out(agent.sceneSound(args.do ?? "view"));
      // The sound packs read, and the folders Maelstrom listens for with how many sounds each has now (empty ones are silent).
      if (action === "packs") return out({ packs: library?.packs?.() ?? [] });
      if (action === "folders") {
        const counts = new Map((library?.groups() ?? []).map((group) => [group.id, group.count]));
        const wanted = String(args.search ?? "").toLowerCase();
        const folders = require("../soundCatalog.cjs").soundFolders().filter((item) => !wanted || item.folder.toLowerCase().includes(wanted)).map((item) => ({ ...item, has: counts.get(item.folder) ?? 0 }));
        return out({ folders, empty: folders.filter((item) => !item.has).length });
      }
      return out(agent.soundscape());
    },
  },
  {
    name: "kraken_kick",
    description: "FG's /kick, the Players window's Kick: send a player away from the table (they can join again). ban: true is the Players window's Ban: they may not sit at this table again (their name, and the address they came from, kept with the campaign) until kraken_players unban.",
    inputSchema: object({ name: string("The player's name"), ban: { type: "boolean", description: "Ban them too" } }, ["name"]),
    run(args, ctx) {
      const gone = needTable(ctx).kick(args.name, { ban: Boolean(args.ban) });
      if (!gone) throw new Error(`Nobody called ${args.name} is at the table.`);
      return out(args.ban ? { kicked: gone, banned: true } : { kicked: gone });
    },
  },
  {
    name: "kraken_ready_check",
    description: "The ready check (chat's /readycheck or /rc, the party sheet's Ready check): after a break, ask who is back at the table. start: every player at the table now is waiting until they press I'm back (one check at a time; a new one ends the last); it ends by itself when everyone is back. back: answer for a player, as their I'm back. end: end it now (chat says who is not back). status (default): the open check, else the last one: waiting, back, open.",
    inputSchema: object({ action: string("start, back, end or status"), player: string("The player's name (back)") }),
    run(args, ctx) {
      const agent = needTable(ctx);
      return out({ readyCheck: agent.readyCheck(args.action || "status", args.player || "") });
    },
  },
  {
    name: "kraken_art_packs",
    description: "Maelstrom's art packs (the start screen's Art packs; the Windows installer offers them too): the character and creature art, downloaded into Documents/Maelstrom VTT/Art Packs. Packs: monsters (a portrait and token for each creature), fantasy (fantasy games' races and classes, and people's faces), scifi, horror (horror and modern games). action list (default): each pack, whether it is installed, its size, and any download under way; download (packs: ids): get them, one at a time, skipping any already there (it returns at once; list shows the progress and what failed).",
    inputSchema: object({ action: string("list or download"), packs: { type: "array", items: { type: "string" }, description: "Pack ids (download): monsters, fantasy, scifi, horror" } }),
    run(args, ctx) {
      if (!ctx.artPacks) throw new Error("Art packs are the GM's Maelstrom app's.");
      return out(args.action === "download" ? ctx.artPacks.download(args.packs) : ctx.artPacks.state());
    },
  },
  {
    name: "kraken_sound_packs",
    description: "Maelstrom's sound packs (the start screen's Sound packs; the Windows installer offers them too): optional audio packs downloaded into Documents/Maelstrom VTT/Sound Packs. Packs: music (battle, exploration, dungeon, tavern themes), ambience (looping environments), sfx (doors, traps, treasure, crowds, voices for the GM), triggers (automatic chat-triggered combat sounds for weapons, armour impacts, spells, wounds and creatures). action list (default): each pack, whether it is installed, its size, and any download under way; download (packs: ids): get them, one at a time, skipping any already there (it returns at once; list shows the progress and what failed).",
    inputSchema: object({ action: string("list or download"), packs: { type: "array", items: { type: "string" }, description: "Pack ids (download): music, ambience, sfx, triggers" } }),
    run(args, ctx) {
      if (!ctx.soundPacks) throw new Error("Sound packs are the GM's Maelstrom app's.");
      return out(args.action === "download" ? ctx.soundPacks.download(args.packs) : ctx.soundPacks.state());
    },
  },
  {
    name: "kraken_sound_pack_maker",
    description:
      "The Sound window's Make a pack: the GM's own sound pack, laid out as Maelstrom's packs are, so the chat triggers, doors, traps and the Sound window find its sounds. The draft is shared with the window (the GM sees it fill). action state (default): the draft (name, author, blurb, sounds by folder, the .kpack's file name, exists: a pack of that name is there already); categories (search: part of a folder or what goes in it): every folder to fill, by section (music, ambience, effects, triggers, voices), with what goes in it and what plays it; a folder of your own may go under music/, ambience/, oneshots/ or sfx/Effects/, a new creature's at sfx/Monsters/<Name>/Attack (Hurt, Death; sfx/Animals the same: found from a creature's name), a new weapon's at sfx/Weapons/<Name>/Attack (Hit, Crit, Fumble: played by a trigger); add (folder, files: paths of audio files on this computer: copied into the draft); dir (folder: that folder of the draft on disk, Documents/Maelstrom VTT/Sound Packs/Make a pack/<folder>, made if need be: sounds put there count too); remove (ids: drafted sounds, from state); set (name, author, blurb; credits: the pack's CREDITS.txt, one line per sound that is not your own, \"\" takes it out; triggers: the pack's own chat-trigger rules [{ name, on, match, result, sound }], [] takes them out); clear (delete every sound in the draft); make (replace: true to overwrite a pack of that name): writes <name>.kpack into Documents/Maelstrom VTT/Sound Packs (never one of Maelstrom's own pack names) and the sounds play at once; the draft stays, to change and make again.",
    inputSchema: object({
      action: { type: "string", enum: ["state", "categories", "add", "dir", "remove", "set", "clear", "make"] },
      folder: string("Where the sounds go, e.g. sfx/Weapons/Sword/Hit, ambience/Tavern, music/My Theme"),
      files: { type: "array", items: { type: "string" }, description: "add: audio files' paths" },
      ids: { type: "array", items: { type: "string" }, description: "remove: drafted sounds' ids" },
      search: string("categories: part of a folder or what goes in it"),
      name: string("set: the pack's name (its file name too)"),
      author: string("set: who made it"),
      blurb: string("set: what is in it"),
      credits: string("set: the pack's credits (CREDITS.txt)"),
      triggers: { type: "array", items: { type: "object" }, description: "set: the pack's own chat-trigger rules" },
      replace: { type: "boolean", description: "make: overwrite a pack of the same name" },
    }),
    async run(args, ctx) {
      if (!ctx.soundPackMaker) throw new Error("Sound packs are made in the GM's Maelstrom app.");
      const action = args.action ?? "state";
      const answer = await ctx.soundPackMaker.run(action, args);
      if (action === "categories" && args.search) {
        const wanted = String(args.search).toLowerCase();
        return out({ ...answer, folders: answer.folders.filter((item) => `${item.folder} ${item.what}`.toLowerCase().includes(wanted)) });
      }
      return out(answer);
    },
  },
];

module.exports = { TOOLS };
