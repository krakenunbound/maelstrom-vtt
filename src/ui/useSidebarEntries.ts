import { useSyncExternalStore } from "react";
import { listOf, sidebarLists } from "../books/Records";
import type { Session } from "../session/useSession";
import { manifestOf } from "../rulesets";
import { has, rulesetFor } from "../../shared/rulesets/registry.mjs";
import { cardsStore } from "../cards/cardsStore";
import type { SidebarEntry, SidebarGroup } from "./Sidebar";

export function useSidebarEntries(session: Session, scene: boolean, sceneName: string) {
  const gm = session.role === "dm";
  // FG's sidebar: the tools along the top, then the categories. A list
  // (Items, NPCs, Classes, Races, Spells...) opens on its own window, every
  // active book's records under the book's name.
  const listEntry = (id: string, label: string, icon: string): SidebarEntry => ({ kind: "records", payload: id, label, icon, title: label });
  const characterIcon: Record<string, string> = { "siegepackage:class": "shield", class: "shield", "siegepackage:race": "crown", race: "crown", siegepower: "wand", spell: "wand", feat: "sparkle", background: "scroll", skill: "check", class_specialization: "shield", race_subrace: "crown" };
  const characterLists = sidebarLists(session.records, "Character", session.ruleset)
    .filter((item) => item.id !== "siegepackage")
    .map((item) => listEntry(item.id, item.label, item.icon ?? characterIcon[item.id] ?? "shield"));
  const customCampaignLists = sidebarLists(session.records, "Campaign", session.ruleset)
    .filter((item) => !["npc", "item", "itemtemplate", "story", "table", "quest", "battle", "treasureparcel", "shop", "vehicle"].includes(item.id))
    .map((item) => listEntry(item.id, item.label, item.icon ?? "bookmark"));
  const customWorldLists = sidebarLists(session.records, "World", session.ruleset)
    .filter((item) => item.id !== "location")
    .map((item) => listEntry(item.id, item.label, item.icon ?? "map"));
  const hasPackages = Object.values(session.records).some((record) => record.type === "siegepackage" && listOf(record) === "siegepackage");
  // The campaign's own story, tables and quests a player has been shown (the GM's are under World and Campaign).
  const sharedLists = sidebarLists(session.records, "Campaign", session.ruleset)
    .filter((item) => ["story", "table", "quest"].includes(item.id))
    .map((item) => listEntry(item.id, item.label, item.id === "story" ? "scroll" : item.id === "table" ? "table" : "flag"));
  const combatBadge = session.combat.round > 0 ? session.combat.round : undefined;
  // A player's way back to the table's map after closing its window (the GM
  // opens maps from Images, the Library or a book, and the map window comes to
  // the front by itself: no button for it).
  const mapTool: SidebarEntry[] = scene ? [{ kind: "map", label: "Map", icon: "map", title: sceneName || "Map" }] : [];
  // The campaign's game: what its manifest switches on (docs/core-ui-design.md, 4.6).
  const game = manifestOf(session.ruleset);
  // The combat window, under the game's own word (Forged in the Dark: its Score panel).
  const combatTool: SidebarEntry = game.combatLabel ? { kind: "combat", label: game.combatLabel, icon: "combat", title: game.combatLabel } : { kind: "combat", label: "Combat", icon: "combat", title: "Combat Tracker", badge: combatBadge };
  // The game's own windows (starships, oracles, Delve's sites, or declarative custom pack windows), each only where its feature is on.
  const gameWindows: SidebarEntry[] = (game.windows ?? [])
    .filter((item) => (!item.gm || gm) && (!item.feature || has(game, item.feature)))
    .map((item) =>
      item.id && !item.kind
        ? { kind: "packwindow" as SidebarEntry["kind"], payload: item.id, label: item.label || item.title || item.id, icon: item.icon || "bookmark", title: item.title ?? item.label ?? item.id }
        : { kind: (item.kind ?? "packwindow") as SidebarEntry["kind"], ...(item.id ? { payload: item.id } : {}), label: item.label || item.title || "", icon: item.icon || "bookmark", title: item.title ?? item.label ?? "" },
    );
  // FG's Party Sheet sits with the Combat Tracker, for the GM and players alike.
  const partyTool: SidebarEntry = { kind: "party", label: "Party", icon: "party", title: "Party Sheet" };
  // And the Calendar, with the system's tools along the top.
  const calendarTool: SidebarEntry = { kind: "calendar", label: "Calendar", icon: "calendar", title: "Calendar" };
  const diceTool: SidebarEntry = { kind: "dice", label: "Dice", icon: "d20", title: "Dice & Tower", hint: "3D dice skins, dice packs, dice tower, and table dice rules" };
  const soundTool: SidebarEntry = { kind: "sound", label: gm ? "Sound" : "Audio", icon: "music", title: gm ? "Sound & Music" : "Audio & Volume", hint: gm ? "Voices, SFX, ambience, music, chat triggers, sound packs, and audio options" : "Audio volumes and alert chimes" };
  const systemTool: SidebarEntry = { kind: "system", label: "System", icon: "activity", title: "System", hint: "Live CPU/RAM/GPU performance monitor, folders, backups, and logs" };
  const tools: SidebarEntry[] = gm
    ? [
        combatTool,
        partyTool,
        // Effects (conditions, buffs, lights, each dragged onto a creature).
        { kind: "effects", label: "Effects", icon: "flask", title: "Effects" },
        calendarTool,
        { kind: "assistant", label: "Assistant", icon: "sparkle", title: "DM Assistant" },
        { kind: "studio", label: "Map Studio", icon: "pen", title: "Map Studio" },
        { kind: "players", label: "Players", icon: "players", title: "Players" },
        // The GM's record of the sitting (not a player's), with the GM's other tools.
        { kind: "sessionlog", label: "Session Log", icon: "scroll", title: "Session Log" },
        diceTool,
        soundTool,
        { kind: "settings", label: "Settings", icon: "settings", title: "Settings" },
        systemTool,
      ]
    : [
        ...mapTool,
        combatTool,
        partyTool,
        calendarTool,
        diceTool,
        soundTool,
        { kind: "settings", label: "Settings", icon: "settings", title: "Settings" },
        systemTool,
      ];
  // FG's Characters button opens Character Selection, for the GM (every character) and a player alike;
  // a card there opens its sheet in a window of its own (as does a portrait at the top).
  const charactersEntry: SidebarEntry = { kind: "charselect", label: "Characters", icon: "character", title: "Character Selection", launch: "characters", openOnly: true };
  const cardsOn = useSyncExternalStore(cardsStore.subscribe, cardsStore.settings).on;
  const groups: SidebarGroup[] = [
    {
      id: "library",
      label: "Library",
      entries: [
        ...(gm ? [{ kind: "books" as const, payload: "activation", label: "Modules", icon: "package", title: "Modules", hint: "Make a book active for this campaign" }] : []),
        { kind: "books", label: "Books", icon: "book", title: "Books" },
        ...(gm ? [{ kind: "assets" as const, label: "Assets", icon: "image", title: "Assets" }] : []),
      ],
    },
    {
      id: "player",
      label: "Player",
      entries: [
        charactersEntry,
        ...(hasPackages ? [listEntry("siegepackage", "Packages", "package")] : []),
        // Ability cards, for whoever turned them on in Settings (this browser's choice).
        ...(cardsOn ? [{ kind: "cards" as const, label: "Cards", icon: "wand", title: "Cards" }] : []),
        // The game's own windows: starships in the 2d6 games, Ironsworn's oracles and Delve's sites.
        ...gameWindows,
        { kind: "notes", label: gm ? "Notes" : "Player Notes", icon: "chat", title: gm ? "Notes" : "Player Notes" },
        // Effects, for a player the GM lets put them on (Settings: lights, conditions or all); the GM's is among the tools.
        ...(!gm && (session.options.playerEffects ?? "conditions") !== "none" ? [{ kind: "effects" as const, label: "Effects", icon: "flask", title: "Effects" }] : []),
        // Progress clocks: a game with the clocks feature (Forged in the Dark), or any game that has some.
        ...(has(game, "clocks") || session.clocks.clocks.length ? [{ kind: "clocks" as const, label: "Clocks", icon: "hourglass", title: "Clocks" }] : []),
        ...(gm || session.options.motd?.text || session.options.motd?.links?.length ? [{ kind: "motd" as const, label: "MotD", icon: "flag", title: "Message of the Day" }] : []),
        // The GM's Session Log: each sitting's chat, read back and exported.
      ],
    },
    {
      id: "campaign",
      label: "Campaign",
      entries: gm
        ? [
            { kind: "adventure", payload: "battle", label: "Encounters", icon: "encounter", title: "Encounters", hint: "Every active adventure's encounters" },
            { kind: "theater", label: "Stage", icon: "crown", title: "Stage & Theater of the Mind", hint: "Pre-built Theater of the Mind Acts, cast spotlights & optional Campaign Landing Scene" },
            { kind: "imagelist", label: "Images", icon: "image", title: "Images" },
            { kind: "library", label: "Adventures", icon: "map", title: "Library" },
            listEntry("item", "Items", "bag"),
            // The Item Forge's templates: where the game has a forge, or its books bring templates.
            ...(rulesetFor(session.ruleset ?? "").forge || Object.values(session.records).some((record) => record.type === "itemtemplate") ? [listEntry("itemtemplate", "Item Templates", "template")] : []),
            listEntry("npc", "NPCs", "skull"),
            { kind: "adventure", payload: "parcel", label: "Parcels", icon: "coins", title: "Parcels", hint: "Every active adventure's treasure parcels" },
            { kind: "adventure", payload: "table", label: "Tables", icon: "table", title: "Tables", hint: "The campaign's random tables and every active adventure's" },
            listEntry("quest", "Quests", "flag"),
            listEntry("vehicle", "Vehicles", "ship"),
            ...customCampaignLists,
          ]
        : [
            ...(Object.values(session.records).some((r) => r.type === "item") ? [listEntry("item", "Items", "bag")] : []),
            ...(Object.values(session.records).some((r) => r.type === "npc") ? [listEntry("npc", "NPCs", "skull")] : []),
            ...sharedLists,
            ...customCampaignLists,
          ],
    },
    ...(gm ? [{ id: "world", label: "World", entries: [listEntry("location", "Locations", "map"), { kind: "adventure" as const, payload: "story", label: "Story", icon: "scroll", title: "Story", hint: "Every active adventure's story entries" }, ...customWorldLists] }] : []),
    { id: "character", label: "Character", entries: characterLists },
  ];
  const launchers = [...tools, ...groups.flatMap((group) => group.entries)];
  return { tools, groups, launchers };
}
