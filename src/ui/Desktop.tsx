import { SaveWarning } from "./settings/SavingSettings";
import { AskHost } from "./Ask";
import { BRAND } from "../../shared/brand.mjs";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { BellAndHands, HandButton, PauseButton, PauseVeil, PlayerMenu, ReconnectBanner, SceneTitleCard, seatState, useIdle, usePlayerMenu } from "./SessionTools";
import { Picture } from "../characters/ArtPicker";
import { CharacterPanel } from "../characters/CharacterPanel";
import { CharacterSelect } from "../characters/CharacterSelect";
import { BookRecordWindow, RecordsWindow, RecordWindow } from "../books/Records";
import { shareDrop, UndoToast } from "../books/RecordEditor";
import { savedSignIn, type QuickSlot, type Session } from "../session/useSession";
import { diceStore } from "../dice/diceStore";
import { reducedMotion } from "./accessibility";
import { ChatDock } from "./ChatDock";
import { manifestOf, PANELS } from "../rulesets";
import { setActionConditions, setActionRolls } from "./InlineRolls";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { Mark } from "./Emblem";
import { TableDecal } from "./TableDecal";
import { isLightTheme, themeInfoOf } from "./themes";
import { applyThemeColorsToRoot, clearThemeColorsFromRoot } from "./customThemes";
import { applyFrameStyleToRoot } from "./frameStyles";
import { LevelUpDialog } from "../characters/LevelUpDialog";
import { SwadeAdvanceDialog } from "../characters/SwadeAdvanceDialog";
import { ApplyDialog } from "../characters/ApplyDialog";
import { MediaPlayerFloating } from "../sound/MediaPlayer";
import { QuickSlots } from "./QuickSlots";
import { slotDrag } from "./linkDrag";
import { QuickSearch } from "./QuickSearch";
import { ShortcutsModal } from "./ShortcutsModal";
import type { Kind as AdventureKind } from "../books/Library";
import { ClocksStrip } from "../notes/ClocksWindow";
import { ReadAloudBubble, useAnyMapShown } from "../books/ReadAloudBubble";
import { readAloud } from "../books/readAloud";
import { mapWindow, imageWindow, studioOpener } from "../table/imageWindow";
import { TheaterStage } from "../theater/TheaterStage";
import type { TheaterAct } from "../theater/theaterData";
import { Icon } from "./icons";
import { sound } from "../sound/soundEngine";
import { FloatingWindow, useWindows, WindowTray, type OpenWindow } from "./Windows";
import type { WindowKind } from "./windowPlacement";
import { Sidebar, type SidebarEntry } from "./Sidebar";
import { TurnCard } from "../combat/TurnCard";
import { TurnTimer } from "../combat/TurnTimer";
import { TorchTimer } from "./TorchTimer";
import { cssRect } from "./pageZoom";
import { GM } from "./gmTitle";
import { GettingStarted, PlayerGettingStarted } from "./GettingStarted";
import { ManualDiceDialog } from "../dice/ManualDice";
import { useWallpaperStyle } from "./useWallpaperStyle";
import { CombatList } from "./CombatList";
import { ActionToasts, ReadyBanner, TableToast, SessionClock } from "./TableNotifications";
import { useReopenWindows } from "./useReopenWindows";
import { deferredPanel } from "./onDemand";
import { useSidebarEntries } from "./useSidebarEntries";
import { useWindowCommands } from "./useWindowCommands";

const DOC_USER_GUIDE_ID = "Maelstrom VTT User and GM Guide";

// Load optional windows on first use, including windows reopened from a save.
const ShipsWindow = deferredPanel(() => import("../ships/ShipsWindow").then(m => m.ShipsWindow));
const CombatTracker = deferredPanel(() => import("../combat/CombatTracker").then(m => m.CombatTracker));
const PartySheet = deferredPanel(() => import("../party/PartySheet").then(m => m.PartySheet));
const SoundWindow = deferredPanel(() => import("../sound/SoundWindow").then(m => m.SoundWindow));
const AssetsWindow = deferredPanel(() => import("../books/AssetsWindow").then(m => m.AssetsWindow));
const TheaterWindow = deferredPanel(() => import("../theater/TheaterWindow").then(m => m.TheaterWindow));
const SettingsWindow = deferredPanel(() => import("./Settings").then(m => m.SettingsWindow));
const ThemesWindow = deferredPanel(() => import("./Settings").then(m => m.ThemesWindow));
const DiceHubWindow = deferredPanel(() => import("./Settings").then(m => m.DiceHubWindow));
const DecalPicker = deferredPanel(() => import("./Settings").then(m => m.DecalPicker));
const BooksWindow = deferredPanel(() => import("../books/Books").then(m => m.BooksWindow));
const ModuleExport = deferredPanel(() => import("../books/ModuleExport").then(m => m.ModuleExport));
const BookWindow = deferredPanel(() => import("../books/Books").then(m => m.BookWindow));
const BookPageWindow = deferredPanel(() => import("../books/Books").then(m => m.BookPageWindow));
const ImagesWindow = deferredPanel(() => import("../books/Books").then(m => m.ImagesWindow));
const PictureWindow = deferredPanel(() => import("../books/Books").then(m => m.PictureWindow));
const CalendarWindow = deferredPanel(() => import("../notes/CalendarWindow").then(m => m.CalendarWindow));
const EffectsWindow = deferredPanel(() => import("../effects/EffectsWindow").then(m => m.EffectsWindow));
const ClocksWindow = deferredPanel(() => import("../notes/ClocksWindow").then(m => m.ClocksWindow));
const MotdWindow = deferredPanel(() => import("../notes/MotdWindow").then(m => m.MotdWindow));
const NotesWindow = deferredPanel(() => import("../notes/Notes").then(m => m.NotesWindow));
const NoteWindow = deferredPanel(() => import("../notes/Notes").then(m => m.NoteWindow));
const SessionLogWindow = deferredPanel(() => import("../notes/SessionLog").then(m => m.SessionLogWindow));
const ReadAloudWindow = deferredPanel(() => import("../books/ReadAloudBubble").then(m => m.ReadAloudWindow));
const LibraryWindow = deferredPanel(() => import("../books/Library").then(m => m.LibraryWindow));
const AdventureList = deferredPanel(() => import("../books/Library").then(m => m.AdventureList));
const StoryWindow = deferredPanel(() => import("../books/Library").then(m => m.StoryWindow));
const ImagesList = deferredPanel(() => import("../books/ImagesList").then(m => m.ImagesList));
const StudioWindow = deferredPanel(() => import("../studio/StudioWindow").then(m => m.StudioWindow));
const SystemWindow = deferredPanel(() => import("./SystemWindow").then(m => m.SystemWindow));
const AssistantWindow = deferredPanel(() => import("./AssistantWindow").then(m => m.AssistantWindow));
const PlayersWindow = deferredPanel(() => import("./PlayersWindow").then(m => m.PlayersWindow));
const FoldersWindow = deferredPanel(() => import("./FoldersWindow").then(m => m.FoldersWindow));
const CampaignWindow = deferredPanel(() => import("./CampaignWindow").then(m => m.CampaignWindow));
const KritsWindow = deferredPanel(() => import("../combat/KritsWindow").then(m => m.KritsWindow));
const DeathMarkersWindow = deferredPanel(() => import("../combat/DeathMarkersWindow").then(m => m.DeathMarkersWindow));
const OraclesWindow = deferredPanel(() => import("../ironsworn/IronswornWindows").then(m => m.OraclesWindow));
const DelveWindow = deferredPanel(() => import("../ironsworn/IronswornWindows").then(m => m.DelveWindow));
const PackWindow = deferredPanel(() => import("./PackWindow").then(m => m.PackWindow));
const CardsWindow = deferredPanel(() => import("../cards/CardsWindow").then(m => m.CardsWindow));

// The 3D dice (three.js and cannon) load when the table first shows them.
const DiceLayer = lazy(() => import("../dice/DiceLayer"));

// The table for both sides, laid out as FG's desktop: the map (or the emblem)
// fills the screen; the sidebar on the right opens windows; chat with the
// dice tray sits bottom left; characters' portraits along the top.
export function Desktop({
  session,
  scene,
  sceneId = "",
  sceneName = "",
  sceneBar,
  preparing = false,
  preparingMap = false,
  emptyGM,
  onOpenAdventure,
  openMaps = async () => undefined,
  onMapClosed,
  mapHeld = "",
  overlay,
  mapLink = null,
}: {
  session: Session;
  scene: ReactNode | null;
  // The open map's scene: its window opens when a new one does (FG's image window).
  sceneId?: string;
  sceneName?: string;
  sceneBar: ReactNode;
  preparing?: boolean;
  preparingMap?: boolean;
  // The map's pin (its window's anchor): the scene as a link, for a quick slot.
  mapLink?: QuickSlot | null;
  emptyGM: ReactNode;
  onOpenAdventure: () => void;
  // Opens a map bundle on the table (an FG module's maps from the Library).
  openMaps?: (bytes: Uint8Array, name: string) => Promise<unknown>;
  // The image window's image: its map window closed closes it (the table's map again).
  onMapClosed?: () => void;
  // The table map the GM closed: its window is not opened by itself again.
  mapHeld?: string;
  overlay: ReactNode;
}) {
  const gm = session.role === "dm";
  const windows = useWindows();
  useReopenWindows(session, windows);
  // A player gone quiet dims (idle); the GM's menu for a player (Players' rows, the portraits).
  useIdle(session);
  const playerMenu = usePlayerMenu();
  // FG's character list along the top: every character at the table, for both sides.
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  // The party along the top; in a fight, in initiative order when the GM chooses (the table option
  // partyByInitiative): those on the tracker in turn order, the rest after them as they were.
  const byInitiative = Boolean((session.options as { partyByInitiative?: boolean }).partyByInitiative) && session.combat.entries.length > 0;
  const turnIndex = (id: string) => {
    const at = session.combat.entries.findIndex((item) => item.recordId === id);
    return at < 0 ? Number.MAX_SAFE_INTEGER : at;
  };
  // FG's CLSH: everyone's characters, or only those whose players are at the table.
  const shownRoster = session.options.partyShown === "active" ? session.roster.filter((entry) => entry.online) : session.roster;
  const portraits = byInitiative ? [...shownRoster].sort((a, b) => turnIndex(a.id) - turnIndex(b.id)) : shownRoster;
  // When their order changes the portraits slide to their new places (measured before and after), not jump.
  const stripRef = useRef<HTMLDivElement>(null);
  const chipPlaces = useRef(new Map<string, number>());
  const portraitOrder = portraits.map((entry) => entry.id).join(",");
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const still = reducedMotion();
    for (const chip of strip.querySelectorAll<HTMLElement>("[data-portrait]")) {
      const id = chip.dataset.portrait ?? "";
      const left = cssRect(chip).left;
      const before = chipPlaces.current.get(id);
      chipPlaces.current.set(id, left);
      if (before !== undefined && Math.abs(before - left) > 1 && !still) chip.animate([{ transform: `translateX(${before - left}px)` }, { transform: "none" }], { duration: 450, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  }, [portraitOrder]);
  const { tools, groups, launchers } = useSidebarEntries(session, Boolean(scene), sceneName);
  const entryOpen = (entry: SidebarEntry) => windows.windows.some((item) => item.key === (entry.payload ? `${entry.kind}:${entry.payload}` : entry.kind));
  // The link a record's window carries (its anchor, top left): what it shows, to drag anywhere.
  // Every window is a link (its anchor top left): a record's to that record, any other to the window itself.
  const linkOf = (item: OpenWindow): QuickSlot | null => {
    const id = item.payload ?? "";
    const label = item.title;
    const own = recordLinkOf(item, id, label);
    if (own) return own;
    // A Character Wizard is made new each time: no link to one in progress.
    if (item.kind === "characters" && id.startsWith("new")) return null;
    return { kind: "window", window: item.kind, title: item.title, ...(id ? { payload: id } : {}), label };
  };
  const recordLinkOf = (item: OpenWindow, id: string, label: string): QuickSlot | null => {
    if (!id) return null;
    if (item.kind === "sheet") return { kind: "sheet", record: id, label };
    if (item.kind === "note") return { kind: "note", record: id, label };
    if (item.kind === "record") {
      const type = session.records[id]?.type;
      return type === "character" ? { kind: "sheet", record: id, label } : type === "note" ? { kind: "note", record: id, label } : { kind: "record", record: id, label };
    }
    if (item.kind === "bookrecord") return { kind: "record", record: id, label };
    if (item.kind === "picture" && id.includes("|")) return { kind: "picture", book: id.split("|")[0], file: id.split("|").slice(1).join("|"), label };
    if (item.kind === "book") return { kind: "book", book: id, label };
    if (item.kind === "bookpage" && id.includes("|")) return { kind: "book", book: id.split("|")[0], page: id.split("|").slice(1).join("|"), label };
    return null;
  };
  const launch = (entry: SidebarEntry) => (entry.openOnly ? windows.open(entry.kind, entry.title, entry.payload) : windows.toggle(entry.kind, entry.title, entry.payload));
  // The Character Wizard, a new one each time, in a window of its own (which shows the new sheet when it
  // is done); one still open closes first.
  const openWizard = () => {
    for (const item of windows.windows) if (item.kind === "characters" && String(item.payload ?? "").startsWith("new")) windows.close(item.key);
    windows.open("characters", "Character Wizard", `new-${Date.now()}`);
  };
  // Action links in text know this game's checks, saves, skills, and custom conditions.
  const activeManifest = manifestOf(session.ruleset);
  setActionRolls((activeManifest.party?.groupCheck || undefined)?.rolls);
  setActionConditions(activeManifest.actions);
  const dice =useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  // A folder of music plays track after track: the GM's screen asks for the next, whether or not the Sound window is open.
  useEffect(() => {
    if (!gm) return;
    sound.onMusicEnded(() => session.soundCommand({ type: "music", action: "next" }));
    return () => sound.onMusicEnded(null);
  }, [gm, session.soundCommand]);
  // A sheet whose character this seat may no longer see (the GM took it back) closes.
  useEffect(() => {
    for (const item of windows.windows) if (item.kind === "sheet" && item.payload && !session.records[item.payload]) windows.close(item.key);
  }, [session.records]);
  // The map opens in its own window (FG's image window), with its tools and
  // settings: when a map is opened, or the GM changes the scene; it goes when
  // the map does. A private prep image/portrait opens in a foreground "imageprep"
  // window cleanly on top of any open book, independent of the table map's placement.
  const shownMap = useRef("");
  const mapKind: WindowKind = preparing ? "imageprep" : "map";
  const mapPayload = preparing && (preparingMap || (mapLink?.kind === "scene" && mapLink.adventure.startsWith("@maps/"))) ? "map" : undefined;
  const mapOpenKey = scene ? sceneId || sceneName || "map" : "";
  useEffect(() => {
    if (!mapOpenKey) {
      shownMap.current = "";
      for (const item of windows.windows) if (item.kind === "map" || item.kind === "imageprep") windows.close(item.key);
      return;
    }
    for (const item of windows.windows) {
      if (item.kind === "imageprep" && (!preparing || item.payload !== mapPayload)) windows.close(item.key);
    }
    if (shownMap.current !== `${mapKind}:${mapOpenKey}`) {
      shownMap.current = `${mapKind}:${mapOpenKey}`;
      if (!preparing && mapHeld && (mapOpenKey === mapHeld || sceneId === mapHeld)) return;
      windows.open(mapKind, sceneName || "Map", mapPayload);
    }
  }, [mapOpenKey, sceneName, mapKind, mapPayload, preparing]);
  // Always keep the map/image window's titlebar (docked or popped out) synced to the active map or prep image name.
  useEffect(() => {
    if (!scene) return;
    const title = sceneName || "Map";
    for (const item of windows.windows) {
      if (item.kind === mapKind && item.title !== title) windows.setTitle(item.key, title);
    }
  }, [scene, sceneName, windows, mapKind]);
  // The map/image window to the front (a map or picture link clicked from a book or list).
  useEffect(() => {
    mapWindow.front = () => {
      if (!scene) return;
      windows.open(mapKind, sceneName || "Map", mapPayload, true);
    };
    return () => {
      mapWindow.front = null;
    };
  });
  // Map Studio opened on an image (its page made by Kraken): one window, at that page.
  useEffect(() => {
    studioOpener.open = (url) => {
      for (const item of windows.windows.filter((entry) => entry.kind === "studio" && entry.payload !== url)) windows.close(item.key);
      windows.open("studio", "Map Studio", url);
    };
    return () => {
      studioOpener.open = null;
    };
  });
  // The image window's map window closed by the GM: the image closes too.
  const mapWindowOpen = windows.windows.some((item) => item.kind === mapKind);
  const hadMapWindow = useRef(mapWindowOpen);
  const lastMapKind = useRef(mapKind);
  useEffect(() => {
    if (lastMapKind.current === mapKind && hadMapWindow.current && !mapWindowOpen) onMapClosed?.();
    lastMapKind.current = mapKind;
    hadMapWindow.current = mapWindowOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapWindowOpen, mapKind]);
  // The GM shared the map: it opens again, closed or not.
  const sharedSeen = useRef(session.mapShared);
  useEffect(() => {
    if (session.mapShared === sharedSeen.current) return;
    sharedSeen.current = session.mapShared;
    if (scene) windows.open(mapKind, sceneName || "Map", mapPayload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.mapShared]);
  // A player who holds no character is shown Character Selection on joining, as in FG.
  const offered = useRef(false);
  // Decided from the roster, which comes in the join reply with the seat and its name (the records may come
  // later: a player who holds a character must not be told they hold none).
  useEffect(() => {
    if (gm || offered.current || !session.selfId || !me) return;
    offered.current = true;
    // Theirs only: a released character they can read is not one they hold.
    if (!session.roster.some((entry) => entry.owner && entry.owner.toLowerCase() === me.toLowerCase())) windows.open("charselect", "Character Selection");
  }, [gm, session.selfId, me, session.roster]);
  // The GM shows the players a picture: it opens on their screens, as FG's.
  useEffect(() => {
    if (session.imageShown && !gm) windows.open("images", "Pictures");
  }, [session.imageShown]);

  const [systemTabReq, setSystemTabReq] = useState<{ tab: "performance" | "guides"; seq: number } | null>(null);
  const [theaterPreviewId, setTheaterPreviewId] = useState<string | null>(null);
  // Non-destructive auto-tuck: when Theater Stage goes live, optionally tuck ONLY docked (non-popped)
  // tactical map windows into the tray, and pop them right back where they were when Stage ends.
  // Never disrupts player sheets, chat, party sheet, books, calendar, or multi-monitor popouts!
  const tuckedMapKeysRef = useRef<string[]>([]);
  const lastTheaterActiveRef = useRef<string | null>(null);
  useEffect(() => {
    const activeId = session.theater.activeActId;
    const prevId = lastTheaterActiveRef.current;
    lastTheaterActiveRef.current = activeId;
    const pref = dice.stageAutoHideMapLocal;
    const shouldTuck = pref === "no" ? false : pref === "yes" ? true : session.theater.autoMinimizeMap !== false;
    if (activeId && !prevId && shouldTuck) {
      const toTuck = windows.windows.filter((w) => w.kind === "map" && !w.popped && !w.minimized);
      if (toTuck.length > 0) {
        tuckedMapKeysRef.current = toTuck.map((w) => w.key);
        for (const w of toTuck) windows.minimize(w.key);
      }
    } else if (!activeId && prevId && tuckedMapKeysRef.current.length > 0) {
      const restore = tuckedMapKeysRef.current;
      tuckedMapKeysRef.current = [];
      for (const key of restore) {
        const w = windows.windows.find((item) => item.key === key);
        if (w?.minimized) windows.open(w.kind, w.title, w.payload);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.theater.activeActId, session.theater.autoMinimizeMap, dice.stageAutoHideMapLocal]);

  const dropToBattleMap = (act: TheaterAct) => {
    setTheaterPreviewId(null);
    session.theaterCommand({ action: "stop" });
    if (act.linkedMap?.id) {
      const rec = session.records[act.linkedMap.id];
      const data = (rec?.data ?? {}) as { file?: string; book?: string; own?: boolean };
      if (rec && (data.file || rec.source)) {
        void imageWindow.open?.({ book: data.book || rec.source || "", name: rec.name, file: data.file, own: Boolean(data.own || !rec.source) });
        return;
      }
    }
    if (scene) mapWindow.front?.();
    else if (gm) windows.open("imagelist", "Images");
  };
  const openGuides = () => {
    if (gm) {
      setSystemTabReq((prev) => ({ tab: "guides", seq: (prev?.seq ?? 0) + 1 }));
      windows.open("system", "System");
    } else {
      windows.open("book", "Maelstrom VTT — User & GM Guide", DOC_USER_GUIDE_ID);
    }
  };
  useWindowCommands(windows, launchers, session.records, scene ? sceneName || "Map" : "");
  const myEntry = session.combat.entries.find((entry) => entry.mine && entry.id === session.combat.active) ?? null;
  const myTurn = Boolean(myEntry);
  // A player's turn coming round, on their screen alone (the GM runs every
  // turn): a bell, and a banner across the screen, each as they chose
  // (Settings > You at the table; kept with their name).
  const alerts = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  // Enemy victory cheer: when the last standing friendly combatant drops while foes remain standing.
  const prevFriendsStanding = useRef(0);
  useEffect(() => {
    const entries = session.combat.entries;
    const friendsTotal = entries.filter((e) => e.faction === "friend" && (e.hp ?? 0) > 0).length;
    const friendsStanding = entries.filter((e) => e.faction === "friend" && (e.hp ?? 0) > 0 && (e.wounds ?? 0) < (e.hp ?? 0)).length;
    const foesStanding = entries.filter((e) => e.faction === "foe" && ((e.hp ?? 0) <= 0 || (e.wounds ?? 0) < (e.hp ?? 0))).length;
    if (prevFriendsStanding.current > 0 && friendsTotal > 0 && friendsStanding === 0 && foesStanding > 0) {
      const vol = alerts.sound ? alerts.volume : 0;
      if (vol > 0) void import("../dice/critSound").then((m) => m.playEnemyVictory(vol));
    }
    prevFriendsStanding.current = friendsStanding;
  }, [session.combat.entries, alerts.sound, alerts.volume]);
  const anyMapShown = useAnyMapShown();
  const wallpaperStyle = useWallpaperStyle(session);
  // The table theme (Settings > Look), or this seat's own override (Settings > You at the table).
  const theme = alerts.themeOverride === "default" ? "" : alerts.themeOverride || (session.options.theme ?? "");
  const frameStyle = alerts.themeOverride ? "" : (session.options.frameStyle || themeInfoOf(theme).frameStyle || "");
  const themeColors = alerts.themeOverride ? null : (session.options.themeColors ?? null);
  useEffect(() => {
    const root = document.documentElement;
    if (theme) root.dataset.theme = theme;
    else delete root.dataset.theme;
    root.style.colorScheme = isLightTheme(theme) ? "light" : "dark";
    applyFrameStyleToRoot(root, frameStyle);
    applyThemeColorsToRoot(root, themeColors);
    return () => {
      delete root.dataset.theme;
      delete root.dataset.frame;
      root.style.colorScheme = "dark";
      clearThemeColorsFromRoot(root);
    };
  }, [theme, frameStyle, themeColors?.accent, themeColors?.panel, themeColors?.edge, themeColors?.text, themeColors?.muted]);
  const turnRang = useRef("");
  // FG's Message of the Day: it opens on a player's screen as they join (once a sitting).
  const motdShown = useRef(false);
  // Only as they join (the first moments at the table): a message the GM writes mid-game waits for the sidebar.
  const joinedAt = useRef(Date.now());
  useEffect(() => {
    const motd = session.options.motd;
    if (gm || motdShown.current || !(motd?.text || motd?.links?.length)) return;
    if (Date.now() - joinedAt.current > 8000) {
      motdShown.current = true;
      return;
    }
    motdShown.current = true;
    windows.open("motd", "Message of the Day");
  }, [gm, session.options.motd]);
  // The GM reads boxed text aloud (books, stories, records): the buttons show on the GM's screen only.
  useEffect(() => {
    readAloud.register(gm ? session.sendReadAloud : null);
    return () => readAloud.register(null);
  }, [gm, session.sendReadAloud]);
  const [banner, setBanner] = useState<{ key: string; name: string } | null>(null);
  useEffect(() => {
    const key = myTurn ? `${session.combat.round}:${session.combat.active}` : "";
    if (!gm && key && key !== turnRang.current) {
      if (alerts.turnSound !== false) sound.yourTurn(session.ruleset);
      if (alerts.turnBanner !== false) setBanner({ key, name: myEntry?.name ?? "" });
      // FG's CMAT: the map centres on this person's token at their turn, or centres and selects it.
      if (myEntry?.tokenId && alerts.turnFocus !== "off") window.dispatchEvent(new CustomEvent(alerts.turnFocus === "select" ? "kraken:select-token" : "kraken:focus-token", { detail: myEntry.tokenId }));
    }
    if (!key) setBanner(null);
    turnRang.current = key;
  }, [myTurn, session.combat.round, session.combat.active]);
  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), 4200);
    return () => window.clearTimeout(timer);
  }, [banner]);
  // The turn timer runs out (the table option turnTimer): a chime on the GM's screen and the active player's, once a turn.
  const timeRang = useRef("");
  const turnEndsAt = session.combat.timer?.endsAt;
  useEffect(() => {
    const key = `${session.combat.round}:${session.combat.active}`;
    if (!turnEndsAt || !(gm || myTurn) || timeRang.current === key) return;
    // Out already as this screen learns of it (joined late): no chime.
    if (turnEndsAt <= Date.now()) {
      timeRang.current = key;
      return;
    }
    const chime = window.setTimeout(() => {
      timeRang.current = key;
      sound.yourTurn(session.ruleset);
    }, Math.max(0, turnEndsAt - Date.now()));
    return () => window.clearTimeout(chime);
  }, [turnEndsAt, gm, myTurn, session.combat.round, session.combat.active]);

  // Ensure every open editor flushes and triggers an immediate durable host save on window close or Leave.
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const [leaveCopyStatus, setLeaveCopyStatus] = useState("");
  const flushEditors = async () => {
    const promises: Promise<unknown>[] = [];
    window.dispatchEvent(new CustomEvent("maelstrom:flush-editors", { detail: { promises } }));
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (promises.length > 0) {
      await Promise.race([Promise.allSettled(promises), new Promise((resolve) => window.setTimeout(resolve, 1500))]);
    }
    // Give React state/WebSocket writes one macrotask to reach the host before requesting a durable checkpoint.
    await new Promise((resolve) => window.setTimeout(resolve, 40));
  };
  const flushAndSave = () => {
    if (!gm) return;
    window.dispatchEvent(new CustomEvent("maelstrom:flush-editors", { detail: { promises: [] } }));
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    session.tableCommand({ type: "save" });
  };
  useEffect(() => {
    if (!gm) return;
    const onUnload = () => flushAndSave();
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("pagehide", onUnload);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gm]);
  const leaveSafely = async () => {
    if (!gm) {
      session.leave();
      return;
    }
    if (leaving) return;
    setLeaving(true);
    setLeaveError("");
    setLeaveCopyStatus("");
    try {
      await flushEditors();
      const campaignId = session.hostInfo?.campaignId;
      if (window.kraken?.manageCampaign && campaignId) {
        const res = (await window.kraken.manageCampaign({ action: "save", id: campaignId })) as { savedAt?: number; gen?: number } | undefined;
        if (!res || typeof res.savedAt !== "number") {
          throw new Error("The host did not confirm a durable save generation.");
        }
        session.leave();
        return;
      }
      session.tableCommand({ type: "save", reqId: `leave-${Date.now()}` });
      window.setTimeout(() => session.leave(), 180);
    } catch (err) {
      setLeaveError(err instanceof Error ? err.message : "Could not save the campaign before leaving.");
      setLeaving(false);
    }
  };
  const saveCopyOnLeaveError = async () => {
    const campaignId = session.hostInfo?.campaignId;
    if (!window.kraken?.manageCampaign || !campaignId) return;
    setLeaveCopyStatus("Exporting backup copy…");
    try {
      const out = (await window.kraken.manageCampaign({ action: "export", id: campaignId })) as { path?: string } | undefined;
      setLeaveCopyStatus(out?.path ? `Saved copy to ${out.path}` : "Backup copy exported.");
    } catch (err) {
      setLeaveCopyStatus(err instanceof Error ? err.message : "Could not export a copy.");
    }
  };
  const [combatBarMode, setCombatBarMode] = useState(false);
  const [cinematicFocus, setCinematicFocus] = useState(false);
  const [mobileView, setMobileView] = useState<"map" | "chat" | "sheet">("map");
  const stageLiveNow = Boolean(session.theater.activeActId || theaterPreviewId || (session.theater.landingEnabled && session.theater.landingActId && !scene));
  useEffect(() => {
    if (!stageLiveNow && cinematicFocus) setCinematicFocus(false);
  }, [stageLiveNow, cinematicFocus]);
  const combatListSize = dice.combatList ?? 6;
  const hasCombatEntries = session.combat.entries.length > 0;
  const showCombatStrip = combatListSize > 0 && hasCombatEntries;
  useEffect(() => {
    if (!showCombatStrip && combatBarMode) setCombatBarMode(false);
  }, [showCombatStrip, combatBarMode]);
  const combatLive = session.combat.round > 0 && Boolean(session.combat.active);
  const canPassTurn = (gm && combatLive) || (myTurn && session.combat.round > 0);

  return (
    <div className="shell desktop-shell" data-session={session.role}>
      <header className="menubar">
        <div className="brand brand-mark" title={`${BRAND.name} ${__KRAKEN_VERSION__}`}>
          <Mark />
        </div>
        <div className="top-token-dock" data-mode={combatBarMode && showCombatStrip ? "combat" : "party"}>
          <button
            type="button"
            className={["top-bar-toggle", combatBarMode && showCombatStrip ? "on" : "", !(combatBarMode && showCombatStrip) && combatLive ? "live" : ""].filter(Boolean).join(" ")}
            data-action="top-bar-mode"
            title={
              combatBarMode && showCombatStrip
                ? "Switch back to character portraits"
                : showCombatStrip
                  ? "Combat mode: show turn order cards, initiative, health, effects and pass turn"
                  : "Open Combat Tracker"
            }
            aria-label={combatBarMode && showCombatStrip ? "Show party portraits" : "Switch to combat mode"}
            aria-pressed={combatBarMode && showCombatStrip}
            onClick={() => {
              if (showCombatStrip) setCombatBarMode((now) => !now);
              else windows.open("combat", "Combat Tracker");
            }}
          >
            <Icon name={combatBarMode && showCombatStrip ? "party" : "combat"} size={16} />
          </button>
          {combatBarMode && showCombatStrip ? (
            <CombatList session={session} onOpenSheet={(id, name) => windows.open("sheet", name, id)} />
          ) : (
            <div ref={stripRef} className={portraits.length > 5 ? "portrait-strip compact" : "portrait-strip"} aria-label={gm ? "The party" : "Your characters"}>
              {portraits.map((entry) => {
                const active = session.combat.entries.some((item) => item.recordId === entry.id && item.id === session.combat.active);
                // The GM opens any sheet; a player their own. Whose it is shows beneath, as FG's.
                const opens = gm || (Boolean(me) && entry.owner.toLowerCase() === me.toLowerCase());
                // Its holder away (/afk), idle or reconnecting: the portrait dims; a raised hand shows on it.
                const holder = entry.owner ? session.players.find((seat) => seat.role === "player" && seat.name.toLowerCase() === entry.owner.toLowerCase()) : undefined;
                const quiet = seatState(holder);
                const classes = ["portrait-chip", active ? "active" : "", entry.owner && !entry.online ? "away" : "", quiet ? "quiet" : "", opens ? "" : "theirs"].filter(Boolean).join(" ");
                return (
                  <button
                    key={entry.id}
                    type="button"
                    className={classes}
                    data-portrait={entry.id}
                    data-quiet={quiet || undefined}
                    title={(opens ? `${entry.name}: open the sheet` : entry.owner ? `${entry.name} (${entry.owner})` : `${entry.name}: no one holds it yet; take it in Character Selection`) + (quiet ? ` · ${entry.owner} is ${quiet}` : "") + (gm ? " · right-click: give, release or keep it" + (holder ? "; Ring bell, View as, Kick, Ban" : "") : "")}
                    onClick={() => (opens ? windows.open("sheet", entry.name, entry.id) : !entry.owner ? windows.open("charselect", "Character Selection") : undefined)}
                    // The GM's: Whisper, Ring bell, View as, Kick, Ban; a player's: Whisper (to whoever holds it).
                    // The GM: give, release or keep the character, and its player's menu; a player: Whisper its player.
                    onContextMenu={
                      gm
                        ? (event) => playerMenu.open(entry.owner, event, { id: entry.id, name: entry.name, owner: entry.owner, released: Boolean(entry.released) })
                        : entry.owner && entry.owner.toLowerCase() === me.toLowerCase()
                          ? (event) => playerMenu.open("", event, { id: entry.id, name: entry.name, owner: entry.owner, released: Boolean(entry.released) })
                          : entry.owner && entry.owner.toLowerCase() !== me.toLowerCase()
                            ? (event) => playerMenu.open(entry.owner, event)
                            : undefined
                    }
                    {...(opens ? slotDrag({ kind: "sheet", record: entry.id, label: entry.name }) : {})}
                    // FG's share with one: a record, a note, a story or a picture dropped on a player's portrait (the GM's).
                    {...(gm && entry.owner ? shareDrop(session, entry.owner) : {})}
                  >
                    <span className="chip-face">
                      {entry.portrait ? <Picture session={session} id={entry.portrait} alt="" /> : <span className="chip-initials">{entry.name.slice(0, 1)}</span>}
                      {active ? <i className="chip-turn-ring" aria-hidden="true" /> : null}
                    </span>
                    {active ? (
                      <span className="chip-turn" data-turn-badge>
                        Turn
                      </span>
                    ) : null}
                    <span className="chip-name">{entry.name}</span>
                    <span className="chip-holder">{entry.owner || "Server"}</span>
                    {holder?.hand ? (
                      <span className="chip-hand" aria-label={`${entry.owner} raised a hand`}>
                        <Icon name="raise" size={14} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
              {canPassTurn ? (
                <button
                  type="button"
                  className="top-pass-turn"
                  data-action="top-pass-turn"
                  title={gm ? "Next turn" : "End my turn"}
                  aria-label={gm ? "Next turn" : "End my turn"}
                  onClick={() => session.ct("next")}
                >
                  <Icon name="next" size={16} />
                </button>
              ) : null}
            </div>
          )}
        </div>
        <div className="session-status">
          <button
            type="button"
            className="ghost quick-search-trigger"
            data-action="quick-search"
            title="Quick search records, notes, books & windows (Ctrl+K)"
            aria-label="Quick search"
            aria-keyshortcuts="Control+k"
            onClick={() => window.dispatchEvent(new Event("kraken:quick-search"))}
          >
            <Icon name="search" size={14} /> <span>Search</span> <kbd>Ctrl+K</kbd>
          </button>
          <button
            type="button"
            className="ghost quick-search-trigger"
            data-action="open-guides"
            title={gm ? "Open Maelstrom VTT User Guide, DM Module Manual & Help" : "Open Maelstrom VTT User Guide"}
            aria-label="Maelstrom Guides"
            onClick={openGuides}
          >
            <Icon name="book" size={14} /> Guides
          </button>
          {session.syncProgress.phase ? (
            <span className="session-sync-pill" role="status" data-sync-phase={session.syncProgress.phase}>
              {session.syncProgress.phase === "receiving-records"
                ? `Receiving records (${session.syncProgress.received}/${session.syncProgress.total})…`
                : "Preparing map…"}
            </span>
          ) : null}
          {myTurn ? <span className="turn-flag">Your turn</span> : null}
          {/* The turn timer beside the flag: the time this turn has left (the GM's table option). */}
          {myTurn ? <TurnTimer timer={session.combat.timer} className="turn-timer-own" /> : null}
          {/* Live torch/lantern countdown when the GM turns on Torch timer in Settings > Bookkeeping. */}
          <TorchTimer session={session} />
          {/* A player's End my turn, always to hand (the combat tracker need not be open); the GM moves a forgotten turn on. */}
          {!gm && myTurn && session.combat.round > 0 ? (
            <button type="button" className="play-button end-my-turn" data-action="end-my-turn" title="Done: the next one in the order takes their turn" onClick={() => session.ct("next")}>
              End my turn <Icon name="next" size={14} />
            </button>
          ) : null}
          {gm ? <PauseButton session={session} /> : <HandButton session={session} />}
          <span className="where">{gm ? `Hosting · ${session.players.length - 1} player${session.players.length === 2 ? "" : "s"}` : `At ${session.remoteLabel}`}</span>
          {/* The session timer: how long the table has been open on this screen (hours:minutes). */}
          <SessionClock />
          {!gm && savedSignIn(session.remoteLabel) ? (
            <button type="button" className="ghost" data-action="sign-out" onClick={() => session.signOut()} title="Sign this browser out of your account at this table, and leave">
              Sign out
            </button>
          ) : null}
          <button type="button" className="ghost" disabled={leaving} onClick={() => void leaveSafely()} title="Save and leave the table">
            <Icon name="leave" size={16} /> {leaving ? "Saving…" : "Leave"}
          </button>
        </div>
      </header>
      {/* The game's strips over the table for everyone (Fate: the scene's aspects and the GM's pool). */}
      {(manifestOf(session.ruleset).strips ?? []).map((ref) => {
        const Strip = PANELS[ref];
        return Strip ? <Strip key={ref} session={session} /> : null;
      })}
      {/* The GM's read-aloud with no map up: over the table. */}
      {!anyMapShown ? <ReadAloudBubble now={session.readAloudNow} onDone={session.dismissReadAloud} floating /> : null}
      <TurnCard session={session} />
      {banner ? (
        <div key={banner.key} className="turn-banner" role="alert" data-turn-banner={banner.name} onClick={() => setBanner(null)}>
          <span className="turn-banner-glow" aria-hidden="true" />
          <strong>Your turn</strong>
          {banner.name ? <span>{banner.name}</span> : null}
        </div>
      ) : null}

      <div className={cinematicFocus ? "desktop cinematic-focus" : "desktop"} data-cinematic-focus={cinematicFocus ? "1" : undefined} data-mobile-view={mobileView}>
        {gm && session.hostInfo?.campaignId ? <SaveWarning id={session.hostInfo.campaignId} /> : null}
        {leaveError ? (
          <div role="alert" className="campaign-save-warning" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <span><strong>Could not save before leaving:</strong> {leaveError}</span>
            <button type="button" className="primary" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => void leaveSafely()}>Retry save</button>
            {session.hostInfo?.campaignId && window.kraken?.manageCampaign ? (
              <button type="button" className="ghost" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => void saveCopyOnLeaveError()}>Save copy (.zip)</button>
            ) : null}
            <button type="button" className="ghost" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => { setLeaveError(""); session.leave(); }}>Leave anyway</button>
            <button type="button" className="ghost" style={{ padding: "3px 8px", fontSize: 12 }} onClick={() => setLeaveError("")}>Cancel</button>
            {leaveCopyStatus ? <span style={{ opacity: 0.9 }}>{leaveCopyStatus}</span> : null}
          </div>
        ) : null}
        <div className="desktop-surface" style={wallpaperStyle}>
          <div className="desktop-empty">
            <TableDecal session={session} />
            {scene || session.theater.activeActId || theaterPreviewId || (session.theater.landingEnabled && session.theater.landingActId) ? null : gm ? emptyGM : <p className="desktop-hint">{GM("The GM has not opened a map yet.")}</p>}
          </div>
          <TheaterStage
            session={session}
            hasMapOpen={Boolean(scene && windows.windows.some((w) => w.kind === "map" && !w.minimized))}
            previewActId={theaterPreviewId}
            cinematicFocus={cinematicFocus}
            onToggleFocus={() => setCinematicFocus((on) => !on)}
            onClearPreview={() => setTheaterPreviewId(null)}
            onOpenDirector={() => windows.open("theater", "Stage & Theater of the Mind")}
            onDropToBattleMap={dropToBattleMap}
          />
        </div>

        <Sidebar tools={tools} groups={groups} isOpen={entryOpen} onLaunch={launch} />

        <ChatDock session={session} />
        {/* Getting started and its tour: the GM's (setting up the table) or a player's own (player steps only), under
            every window. */}
        {gm ? <GettingStarted session={session} mapOpen={Boolean(scene)} /> : <PlayerGettingStarted session={session} foregroundBusy={windows.windows.some((w) => !w.minimized && !w.popped)} />}
        <ClocksStrip session={session} />
        {gm ? <UndoToast session={session} /> : null}
        <TableToast session={session} mapOpen={Boolean(scene)} />
        <ReadyBanner session={session} />
        <ActionToasts session={session} />

        {/* Render all floating windows (including the live table map) inside a single .window-layer parent so
            transitioning the map between initial background z===0, normal z>0, and Always-on-top never unmounts
            or remounts <FloatingWindow> or <MapView>. Stacking order is controlled strictly via CSS z-index. */}
        <div className="window-layer">
          {windows.windows
            .filter((item) => (preparing ? item.kind !== "map" : item.kind !== "imageprep"))
            .map((item) => (
            <FloatingWindow key={item.key} item={item} link={item.kind === "map" || item.kind === "imageprep" ? (scene ? mapLink : null) : linkOf(item)}>
              {item.kind === "imageprep" ? (
                scene ? <div className="map-window prep-view">{scene}</div> : <p className="desktop-hint">No image is open.</p>
              ) : item.kind === "map" ? (
                scene ? (
                  <div className="map-window">
                    <div className="scene-bar">{sceneBar}</div>
                    {scene}
                  </div>
                ) : (
                  <p className="desktop-hint">No map is open.</p>
                )
              ) : null}
              {item.kind === "characters" ? <CharacterPanel session={session} create={String(item.payload ?? "").startsWith("new")} onSheet={(id, name) => { windows.close(item.key); windows.open("sheet", name, id); }} onClose={() => windows.close(item.key)} /> : null}
              {item.kind === "records" ? <RecordsWindow session={session} only={item.payload} onOpen={(record) => windows.open("record", record.name, record.id)} /> : null}
              {item.kind === "adventure" && item.payload && gm ? <AdventureList session={session} kind={item.payload as AdventureKind} onStory={(path, name) => windows.open("story", name, path)} /> : null}
              {item.kind === "story" && item.payload && gm ? <StoryWindow session={session} path={item.payload} /> : null}
              {item.kind === "record" && item.payload ? <RecordWindow session={session} id={item.payload} /> : null}
              {item.kind === "bookrecord" && item.payload ? <BookRecordWindow session={session} book={item.payload.split("|")[0]} path={item.payload.split("|").slice(1).join("|")} /> : null}
              {item.kind === "charselect" ? <CharacterSelect session={session} onSheet={(id, name) => windows.open("sheet", name, id)} onWizard={openWizard} onClose={() => windows.close(item.key)} /> : null}
              {item.kind === "sheet" ? <CharacterPanel session={session} selected={item.payload ?? null} /> : null}
              {item.kind === "party" ? <PartySheet session={session} /> : null}
              {item.kind === "imagelist" && gm ? <ImagesList session={session} /> : null}
              {item.kind === "assets" && gm ? <AssetsWindow session={session} /> : null}
              {item.kind === "studio" && gm ? <StudioWindow project={item.payload} character={(record) => ({ name: session.records[record]?.name ?? "", art: session.recordArtUrl(record, "token") })} /> : null}
              {item.kind === "cards" ? <CardsWindow session={session} characterId={item.payload} /> : null}
              {item.kind === "combat" ? <CombatTracker session={session} /> : null}
              {item.kind === "players" ? <PlayersWindow session={session} onMenu={gm ? playerMenu.open : undefined} /> : null}
              {item.kind === "settings" ? <SettingsWindow session={session} /> : null}
              {item.kind === "system" ? (
                <SystemWindow
                  session={session}
                  tabRequest={systemTabReq}
                  onOpenBook={(bookId, title) => windows.open("book", title, bookId)}
                />
              ) : null}
              {item.kind === "theater" && gm ? (
                <TheaterWindow
                  session={session}
                  previewActId={theaterPreviewId}
                  onPreviewAct={setTheaterPreviewId}
                  onDropToBattleMap={dropToBattleMap}
                />
              ) : null}
              {item.kind === "folders" && gm ? <FoldersWindow /> : null}
              {item.kind === "campaign" && gm ? <CampaignWindow campaignId={session.hostInfo?.campaignId ?? ""} leave={session.leave} /> : null}
              {item.kind === "dice" ? <DiceHubWindow session={session} /> : null}
              {item.kind === "assistant" && gm ? <AssistantWindow /> : null}
              {item.kind === "sound" ? <SoundWindow session={session} /> : null}
              {item.kind === "books" ? <BooksWindow session={session} start={item.payload === "activation" ? "activation" : "books"} onOpenAdventure={gm ? onOpenAdventure : undefined} /> : null}
              {item.kind === "export" && gm ? <ModuleExport session={session} /> : null}
              {item.kind === "book" && item.payload ? <BookWindow session={session} book={item.payload} /> : null}
              {item.kind === "bookpage" && item.payload ? <BookPageWindow session={session} payload={item.payload} /> : null}
              {item.kind === "images" ? <ImagesWindow session={session} /> : null}
              {item.kind === "picture" && item.payload ? <PictureWindow session={session} payload={item.payload} /> : null}
              {item.kind === "notes" ? <NotesWindow session={session} /> : null}
              {item.kind === "calendar" ? <CalendarWindow session={session} /> : null}
              {item.kind === "effects" ? <EffectsWindow session={session} /> : null}
              {item.kind === "clocks" ? <ClocksWindow session={session} /> : null}
              {item.kind === "motd" ? <MotdWindow session={session} /> : null}
              {item.kind === "sessionlog" && gm ? <SessionLogWindow session={session} /> : null}
              {item.kind === "readaloud" ? <ReadAloudWindow log={session.readAloudLog} /> : null}
              {item.kind === "note" && item.payload ? <NoteWindow session={session} id={item.payload} /> : null}
              {item.kind === "themes" ? <ThemesWindow session={session} /> : null}
              {item.kind === "decals" && gm ? <DecalPicker session={session} onClose={() => windows.close(item.key)} /> : null}
              {item.kind === "wallpapers" && gm ? <DecalPicker session={session} kind="wallpaper" onClose={() => windows.close(item.key)} /> : null}
              {item.kind === "krits" && gm ? <KritsWindow session={session} /> : null}
              {item.kind === "ships" ? <ShipsWindow session={session} openMaps={openMaps} /> : null}
              {item.kind === "oracles" ? <OraclesWindow session={session} /> : null}
              {item.kind === "delve" && gm ? <DelveWindow session={session} /> : null}
              {item.kind === "packwindow" && item.payload ? <PackWindow session={session} windowId={item.payload} /> : null}
              {item.kind === "library" && gm ? <LibraryWindow session={session} openMaps={openMaps} /> : null}
              {item.kind === "gmicons" && gm ? <DecalPicker session={session} kind="gmicon" onClose={() => windows.close(item.key)} /> : null}
              {item.kind === "deathmarkers" && gm ? <DeathMarkersWindow session={session} /> : null}
              {item.kind === "towers" && gm ? <DecalPicker session={session} kind="tower" onClose={() => windows.close(item.key)} /> : null}
            </FloatingWindow>
          ))}
        </div>
        {/* Minimized windows, a chip each: a click brings one back. */}
        <WindowTray />
        {/* Above the windows, as FG's hotkey bar: always there to drop onto. */}
        <QuickSlots session={session} />
        <MediaPlayerFloating session={session} />
        {overlay}
        <PauseVeil session={session} />
        <SceneTitleCard session={session} />
        <BellAndHands session={session} />
        <nav className="mobile-bottom-tabs" aria-label="Mobile view switcher" data-mobile-tabs="">
          <button
            type="button"
            className={mobileView === "map" ? "active" : ""}
            aria-pressed={mobileView === "map"}
            onClick={() => {
              setMobileView("map");
              for (const w of windows.windows) {
                if (w.kind !== "map" && !w.minimized && !w.popped) windows.minimize(w.key);
              }
            }}
          >
            <Icon name="map" size={16} /> <span>Map</span>
          </button>
          <button
            type="button"
            className={mobileView === "chat" ? "active" : ""}
            aria-pressed={mobileView === "chat"}
            onClick={() => setMobileView("chat")}
          >
            <Icon name="chat" size={16} /> <span>Chat</span>
          </button>
          <button
            type="button"
            className={mobileView === "sheet" ? "active" : ""}
            aria-pressed={mobileView === "sheet"}
            onClick={() => {
              setMobileView("sheet");
              const mine = !gm && me ? Object.values(session.records).find((r) => r.type === "character" && r.owner?.toLowerCase() === me.toLowerCase()) : null;
              if (mine) windows.open("sheet", mine.name, mine.id);
              else windows.open("charselect", "Character Selection");
            }}
          >
            <Icon name="character" size={16} /> <span>Sheet</span>
          </button>
        </nav>
      </div>
      <PlayerMenu session={session} menu={playerMenu.state} onClose={playerMenu.close} />
      <ReconnectBanner session={session} />
      <LevelUpDialog />
      <SwadeAdvanceDialog />
      <ApplyDialog />
      <AskHost />
      <QuickSearch session={session} />
      <ShortcutsModal />
      {dice.show ? (
        <Suspense fallback={null}>
          {/* FG's Limit rolls to chat window (DRMO), with optional per-seat override. */}
          {(typeof alerts.diceInChatLocal === "boolean" ? alerts.diceInChatLocal : Boolean((session.options as { diceInChat?: boolean }).diceInChat)) ? null : <DiceLayer holdSeconds={session.options.diceHold} naturalTests={rulesetFor(session.ruleset ?? "").naturalTests} ruleset={session.ruleset} />}
        </Suspense>
      ) : null}
      {/* Asked for whether or not 3D dice are shown: a roll waiting for its faces never waits unseen. */}
      <ManualDiceDialog />
    </div>
  );
}
