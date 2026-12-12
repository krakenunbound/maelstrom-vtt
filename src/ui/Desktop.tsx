import { askConfirm, AskHost } from "./Ask";
import { ShipsWindow } from "../ships/ShipsWindow";
import { FoldersWindow } from "./FoldersWindow";
import { CampaignWindow } from "./CampaignWindow";
import { DOC_USER_GUIDE_ID, SystemWindow } from "./SystemWindow";
import { usePreviewed } from "./pickerPreview";
import { BRAND } from "../../shared/brand.mjs";
import { SessionLogWindow } from "../notes/SessionLog";
import { DelveWindow, OraclesWindow } from "../ironsworn/IronswornWindows";
import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { BellAndHands, HandButton, InviteCard, PauseButton, PauseVeil, PlayerMenu, ReconnectBanner, SceneTitleCard, seatState, useIdle, usePlayerMenu } from "./SessionTools";
import { Picture } from "../characters/ArtPicker";
import { CharacterPanel } from "../characters/CharacterPanel";
import { CharacterSelect } from "../characters/CharacterSelect";
import { BookRecordWindow, listOf, RecordsWindow, RecordWindow, sidebarLists } from "../books/Records";
import { shareDrop, UndoToast } from "../books/RecordEditor";
import { CombatTracker } from "../combat/CombatTracker";
import { PartySheet } from "../party/PartySheet";
import { savedSignIn, type QuickSlot, type Session, type CombatEntry } from "../session/useSession";
import { diceStore, rolling } from "../dice/diceStore";
import { barColor, healthColor, reducedMotion } from "../ui/accessibility";
import { agentCommands } from "./agentCommands";
import { ChatDock } from "./ChatDock";
import { manifestOf, PANELS } from "../rulesets";
import { setActionRolls } from "./InlineRolls";
import { has, rulesetFor } from "../../shared/rulesets/registry.mjs";
import { Mark } from "./Emblem";
import { DecalPicker, DiceHubWindow, SettingsWindow, TableDecal, ThemesWindow } from "./Settings";
import { isLightTheme, themeInfoOf } from "./themes";
import { applyThemeColorsToRoot, clearThemeColorsFromRoot } from "./customThemes";
import { applyFrameStyleToRoot } from "./frameStyles";
import { LevelUpDialog } from "../characters/LevelUpDialog";
import { ApplyDialog } from "../characters/ApplyDialog";
import { SoundWindow } from "../sound/SoundWindow";
import { MediaPlayerFloating } from "../sound/MediaPlayer";
import { QuickSlots, slotDrag } from "./QuickSlots";
import { QuickSearch } from "./QuickSearch";
import { KritsWindow } from "../combat/KritsWindow";
import { DeathMarkersWindow } from "../combat/DeathMarkersWindow";
import { AdventureList, LibraryWindow, StoryWindow, type Kind as AdventureKind } from "../books/Library";
import { NotesWindow, NoteWindow } from "../notes/Notes";
import { CalendarWindow } from "../notes/CalendarWindow";
import { EffectsWindow } from "../effects/EffectsWindow";
import { ClocksStrip, ClocksWindow } from "../notes/ClocksWindow";
import { MotdWindow } from "../notes/MotdWindow";
import { ReadAloudBubble, ReadAloudWindow, useAnyMapShown } from "../books/ReadAloudBubble";
import { readAloud } from "../books/readAloud";
import { BooksWindow, BookWindow, BookPageWindow, ImagesWindow, PictureWindow } from "../books/Books";
import { ImagesList } from "../books/ImagesList";
import { AssetsWindow } from "../books/AssetsWindow";
import { StudioWindow } from "../studio/StudioWindow";
import { mapWindow, imageWindow, studioOpener } from "../table/imageWindow";
import { TheaterStage } from "../theater/TheaterStage";
import { TheaterWindow } from "../theater/TheaterWindow";
import type { TheaterAct } from "../theater/theaterData";
import { Icon } from "./icons";
import { sound } from "../sound/soundEngine";
import { FloatingWindow, useWindows, WindowTray, type OpenWindow } from "./Windows";
import { AssistantWindow } from "./AssistantWindow";
import { CardsWindow } from "../cards/CardsWindow";
import { cardsStore } from "../cards/cardsStore";
import { entryId, Sidebar, type SidebarEntry, type SidebarGroup } from "./Sidebar";
import { TurnCard } from "../combat/TurnCard";
import { TurnTimer } from "../combat/TurnTimer";
import { TorchTimer } from "./TorchTimer";
import { cssRect } from "./pageZoom";
import { GM, gmTitle } from "./gmTitle";
import { GettingStarted, PlayerGettingStarted } from "./GettingStarted";

// The 3D dice (three.js and cannon) load when the table first shows them.
const DiceLayer = lazy(() => import("../dice/DiceLayer"));
import { ManualDiceDialog } from "../dice/ManualDice";

// launch: the button's data-launch when it is not the kind (the player's Characters button opening Character Selection).

// Everyone at the table, and how players connect (the GM's).
function PlayersWindow({ session, onMenu }: { session: Session; onMenu?: (name: string, event: ReactMouseEvent) => void }) {
  const info = session.hostInfo;
  return (
    <div className="players-window">
      {info ? (
        <div className="share-card">
          <h3>Joining</h3>
          <p className="hint">Players open one of these in a browser.</p>
          <dl className="share-addresses">
            <dt>This computer</dt>
            <dd>
              <span className="secret">http://127.0.0.1:{info.port}</span>
            </dd>
            {info.lan
              ? info.addresses.map((address) => (
                  <Fragment key={address}>
                    <dt>Your network</dt>
                    <dd>
                      <span className="secret">http://{address}:{info.port}</span>
                    </dd>
                  </Fragment>
                ))
              : null}
            {info.cloud && info.externalV4 ? (
              <>
                <dt>Internet</dt>
                <dd>
                  <span className="secret">http://{info.externalV4}:{info.port}</span>
                </dd>
              </>
            ) : null}
            <dt>Password</dt>
            <dd>{info.publicGame ? <span className="hint">None: a public game, players leave it blank</span> : <span className="secret">{info.password}</span>}</dd>
          </dl>
          <InviteCard session={session} />
        </div>
      ) : null}
      <h3>At the table</h3>
      <ul className="roster-list">
        {session.players.map((seat) => {
          const token = session.map.tokens.find((item) => item.owner === seat.name);
          const state = seatState(seat);
          const controls = session.role === "dm" && seat.role === "player";
          return (
            <li key={seat.id} data-player={seat.id} data-player-name={seat.name} data-role={seat.role} data-state={state || undefined} className={state ? `seat-${state}` : undefined} onContextMenu={controls && onMenu ? (event) => onMenu(seat.name, event) : undefined}>
              <span className="seat-dot" style={{ background: token?.color ?? "#888" }} />
              <span>{seat.name}</span>
              {seat.hand ? <span className="seat-hand" title="Hand raised"><Icon name="raise" size={14} title="Hand raised" /></span> : null}
              {state ? <small className="seat-state">{state === "reconnecting" ? "reconnecting…" : state}</small> : null}
              <span className="seat-role">{seat.role === "dm" ? gmTitle() : "Player"}</span>
              {controls ? (
                <span className="seat-actions">
                  <button type="button" className="ghost icon-button" data-action="ring" aria-label={`Ring ${seat.name}'s bell`} title="Ring bell: a chime and a flash on their screen" disabled={seat.lost} onClick={() => session.ringPlayer(seat.name)}>
                    <Icon name="bell" size={15} />
                  </button>
                  {onMenu ? (
                    <button type="button" className="ghost icon-button" data-action="player-menu" aria-haspopup="menu" aria-label={`More for ${seat.name}`} title="More: View as, Mark away, Kick, Ban" onClick={(event) => onMenu(seat.name, event)}>
                      <Icon name="more" size={15} />
                    </button>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {session.role === "dm" && session.bans.length ? (
        <section className="bans-panel" data-panel="bans">
          <h3>Banned</h3>
          <ul className="accounts-list">
            {session.bans.map((ban) => (
              <li key={`${ban.name}|${ban.address}`} data-ban={ban.name}>
                <Icon name="ban" size={14} />
                <span className="account-name">{ban.name || "(no name)"}</span>
                <small className="hint">{ban.address ? `from ${ban.address} · ` : ""}since {new Date(ban.at).toLocaleDateString()}</small>
                <button type="button" className="ghost" data-action="unban" onClick={() => session.unbanPlayer(ban.name)}>
                  Unban
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {session.role === "dm" ? <AccountsPanel session={session} /> : null}
    </div>
  );
}

// Players' accounts (the GM's, kept by this app for all its campaigns): a
// player's name with an account needs its password to sit down, so no one
// else can take their characters. Make one ahead for a player, set a new
// password for one who forgot theirs (their browsers are signed out), remove one.
function AccountsPanel({ session }: { session: Session }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [makePassword, setMakePassword] = useState("");
  const seatedKey = session.players.map((seat) => seat.name).join("|");
  useEffect(() => session.accountAction({ action: "list" }), [seatedKey]);
  const when = (at: number | null) => (at ? new Date(at).toLocaleDateString() : "never");
  return (
    <section className="accounts-panel" data-panel="accounts">
      <h3>Accounts</h3>
      <p className="hint">A player chooses a password the first time they sit down; after that their name needs it, and their browser remembers them.</p>
      {session.accounts.note ? (
        <p className="hint" role="status">
          Done: {session.accounts.note}.
        </p>
      ) : null}
      {session.accounts.error ? (
        <p className="error-line" role="alert">
          {session.accounts.error}
        </p>
      ) : null}
      <ul className="accounts-list">
        {session.accounts.list.map((account) => (
          <li key={account.name} data-account={account.name}>
            <span className="seat-dot" style={{ background: account.seated ? "#7ccf8a" : "#555" }} title={account.seated ? "At the table" : "Away"} />
            <span className="account-name">{account.name}</span>
            <small className="hint">
              last seen {when(account.seenAt)} · {account.devices} browser{account.devices === 1 ? "" : "s"}
            </small>
            {editing === account.name ? (
              <form
                className="account-reset"
                onSubmit={(event) => {
                  event.preventDefault();
                  session.accountAction({ action: "password", name: account.name, password });
                  setPassword("");
                  setEditing(null);
                }}
              >
                <input type="password" aria-label={`New password for ${account.name}`} value={password} minLength={6} required onChange={(event) => setPassword(event.target.value)} placeholder="New password" />
                <button type="submit">Set</button>
                <button type="button" className="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <span className="account-actions">
                <button type="button" className="ghost" data-action="account-password" onClick={() => setEditing(account.name)} title="Set a new password (a player who forgot theirs); their browsers are signed out">
                  New password
                </button>
                <button
                  type="button"
                  className="ghost"
                  data-action="account-remove"
                  title="Remove the account (their characters keep their name; anyone could sit under it again)"
                  onClick={() => {
                    void askConfirm(`Remove ${account.name}'s account? Anyone could then sit down under that name.`, { ok: "Remove", danger: true }).then((ok) => {
 if (ok) void session.accountAction({ action: "remove", name: account.name });
});
                  }}
                >
                  Remove
                </button>
              </span>
            )}
          </li>
        ))}
        {session.accounts.list.length === 0 ? <li className="hint empty-state">No accounts yet. A player makes one the first time they sit down, or make one here.</li> : null}
      </ul>
      <form
        className="account-create"
        onSubmit={(event) => {
          event.preventDefault();
          session.accountAction({ action: "create", name, password: makePassword });
          setName("");
          setMakePassword("");
        }}
      >
        <input aria-label="New account name" placeholder="Player's name" value={name} maxLength={24} required onChange={(event) => setName(event.target.value)} />
        <input aria-label="New account password" type="password" placeholder="Password" value={makePassword} minLength={6} required onChange={(event) => setMakePassword(event.target.value)} />
        <button type="submit" data-action="account-create">
          Make account
        </button>
      </form>
    </section>
  );
}

// The GM's custom wallpaper tiles the desktop, darkened so the decal and windows
// stand out. When no custom wallpaper is set (or when a player overrides their own
// local theme), each theme supplies its own seamless painted tabletop wallpaper.
function useWallpaperStyle(session: Session) {
  const localSettings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const localOverride = localSettings.themeOverride ?? "";
  const effectiveTheme = localOverride ? (localOverride === "default" ? "" : localOverride) : (session.options.theme ?? "");
  const customWallpaper = usePreviewed("wallpaper", session.options.wallpaper);
  // A player's own local theme override switches them to that theme's painted wallpaper
  // rather than forcing the GM's custom dark/light wallpaper underneath a mismatched theme.
  const useCustom = Boolean(customWallpaper) && !(session.role !== "dm" && localOverride);
  const url = useCustom ? session.decalUrl(customWallpaper, "wallpaper") : "";
  const [big, setBig] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!url || url in big) return;
    const image = new Image();
    image.onload = () => setBig((known) => ({ ...known, [url]: image.naturalWidth >= 1500 }));
    image.src = url;
  }, [url]);
  const fit = usePreviewed("wallpaperFit", session.options.wallpaperFit) || "tile";
  if (url) {
    // As Windows': fill (covers the screen, cropped), fit (the whole picture), stretch, tile, center.
    const shade = big[url] || fit !== "tile" ? 0.2 : 0.42;
    const size = fit === "fill" ? "cover" : fit === "fit" ? "contain" : fit === "stretch" ? "100% 100%" : fit === "center" ? "auto" : big[url] ? "auto" : "384px 384px";
    return {
      backgroundImage: `linear-gradient(rgba(6, 8, 10, ${shade}), rgba(6, 8, 10, ${shade})), url("${url}")`,
      backgroundSize: `auto, ${size}`,
      backgroundRepeat: fit === "tile" ? "repeat" : "no-repeat",
      backgroundPosition: "center",
      backgroundColor: "#06080a",
    };
  }
  const info = themeInfoOf(effectiveTheme);
  const vignette =
    info.mode === "light"
      ? info.id === "parchment"
        ? "radial-gradient(ellipse at 50% 42%, rgba(255, 250, 236, 0.14) 0%, rgba(130, 96, 52, 0.24) 100%)"
        : "radial-gradient(ellipse at 50% 38%, rgba(255, 255, 255, 0.16) 0%, rgba(155, 172, 195, 0.22) 100%)"
      : "radial-gradient(ellipse at 50% 42%, rgba(0, 0, 0, 0.12) 0%, rgba(0, 0, 0, 0.48) 100%)";
  return {
    backgroundImage: `${vignette}, url("${info.wallpaper}")`,
    backgroundSize: `100% 100%, ${info.tileSize}px ${info.tileSize}px`,
    backgroundRepeat: "no-repeat, repeat",
    backgroundPosition: "center, center",
    backgroundColor: info.panel,
  };
}

// The table for both sides, laid out as FG's desktop: the map (or the emblem)
// fills the screen; the sidebar on the right opens windows; chat with the
// dice tray sits bottom left; characters' portraits along the top.
export function Desktop({
  session,
  scene,
  sceneId = "",
  sceneName = "",
  sceneBar,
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
  const characters = Object.values(session.records)
    .filter((record) => record.type === "character")
    .sort((a, b) => a.name.localeCompare(b.name));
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
  // FG's sidebar: the tools along the top, then the categories. A list
  // (Items, NPCs, Classes, Races, Spells...) opens on its own window, every
  // active book's records under the book's name.
  const listEntry = (id: string, label: string, icon: string): SidebarEntry => ({ kind: "records", payload: id, label, icon, title: label });
  const characterIcon: Record<string, string> = { "siegepackage:class": "shield", class: "shield", "siegepackage:race": "crown", race: "crown", siegepower: "wand", spell: "wand", feat: "sparkle", background: "scroll", skill: "check", class_specialization: "shield", race_subrace: "crown" };
  const characterLists = sidebarLists(session.records, "Character", session.ruleset)
    .filter((item) => item.id !== "siegepackage")
    .map((item) => listEntry(item.id, item.label, characterIcon[item.id] ?? "shield"));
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
  // The game's own windows (starships, oracles, Delve's sites), each only where its feature is on.
  const gameWindows: SidebarEntry[] = (game.windows ?? []).filter((item) => (!item.gm || gm) && (!item.feature || has(game, item.feature))).map((item) => ({ kind: item.kind as SidebarEntry["kind"], label: item.label, icon: item.icon, title: item.title ?? item.label }));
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
          ]
        : [
            ...(Object.values(session.records).some((r) => r.type === "item") ? [listEntry("item", "Items", "bag")] : []),
            ...(Object.values(session.records).some((r) => r.type === "npc") ? [listEntry("npc", "NPCs", "skull")] : []),
            ...sharedLists,
          ],
    },
    ...(gm ? [{ id: "world", label: "World", entries: [listEntry("location", "Locations", "map"), { kind: "adventure" as const, payload: "story", label: "Story", icon: "scroll", title: "Story", hint: "Every active adventure's story entries" }] }] : []),
    { id: "character", label: "Character", entries: characterLists },
  ];
  const launchers = [...tools, ...groups.flatMap((group) => group.entries)];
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
  // Action links in text know this game's checks, saves and skills.
  setActionRolls((manifestOf(session.ruleset).party?.groupCheck || undefined)?.rolls);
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
  // the map does. Closed, it stays shut until the next scene or the Map button.
  const shownMap = useRef("");
  const mapOpenKey = scene ? sceneId || sceneName || "map" : "";
  useEffect(() => {
    if (!mapOpenKey) {
      shownMap.current = "";
      for (const item of windows.windows) if (item.kind === "map") windows.close(item.key);
      return;
    }
    if (shownMap.current !== mapOpenKey) {
      shownMap.current = mapOpenKey;
      if (mapHeld && (mapOpenKey === mapHeld || sceneId === mapHeld)) return;
      windows.open("map", sceneName || "Map");
    }
  }, [mapOpenKey, sceneName]);
  // Always keep the map window's titlebar (docked or popped out) synced to the active map or prep image name.
  useEffect(() => {
    if (!scene) return;
    const title = sceneName || "Map";
    for (const item of windows.windows) {
      if (item.kind === "map" && item.title !== title) windows.setTitle(item.key, title);
    }
  }, [scene, sceneName, windows]);
  // The map window to the front (an image clicked that is the table's map already).
  useEffect(() => {
    mapWindow.front = () => windows.open("map", sceneName || "Map");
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
  const mapWindowOpen = windows.windows.some((item) => item.kind === "map");
  const hadMapWindow = useRef(mapWindowOpen);
  useEffect(() => {
    if (hadMapWindow.current && !mapWindowOpen) onMapClosed?.();
    hadMapWindow.current = mapWindowOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapWindowOpen]);
  // The GM shared the map: it opens again, closed or not.
  const sharedSeen = useRef(session.mapShared);
  useEffect(() => {
    if (session.mapShared === sharedSeen.current) return;
    sharedSeen.current = session.mapShared;
    if (scene) windows.open("map", sceneName || "Map");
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
  const live = useRef({ windows, launchers, characters, records: session.records, mapTitle: scene ? sceneName || "Map" : "" });
  live.current = { windows, launchers, characters, records: session.records, mapTitle: scene ? sceneName || "Map" : "" };
  useEffect(
    () =>
      agentCommands.register("windows", (command) => {
        if (command.kind !== "windows") return null;
        const { windows: manager, launchers: kinds, characters: sheets } = live.current;
        const list = () => manager.windows.map((item) => ({ key: item.key, kind: item.kind, title: item.title, poppedOut: item.popped, minimized: Boolean(item.minimized) }));
        if (command.action === "list") return { open: list(), kinds: [...kinds.map((item) => entryId(item)), "sheet", "book", "images", "picture", "note", "themes", "decals", "wallpapers", "gmicons", "towers", "deathmarkers", "krits", "dice", "system", "charselect", "cards"] };
        let key: string = command.window ?? "";
        if (command.window === "note") {
          const id = String(command.record ?? "");
          if (!id) throw new Error("Which note? record is its id.");
          if (command.action === "open") manager.open("note", id, id);
          key = `note:${id}`;
        } else if (command.window === "picture") {
          // record: "<book>|<file>", a picture out on its own.
          const picture = String(command.record ?? "");
          if (!picture.includes("|")) throw new Error('Which picture? record is "<book id>|<file>" (kraken_books contents).');
          if (command.action === "open") manager.open("picture", picture.split("|")[1].split("/").pop() ?? picture, picture);
          key = `picture:${picture}`;
        } else if (command.window === "record") {
          // record: a record's id, or its name.
          const wanted = String(command.record ?? "");
          const found = live.current.records[wanted] ?? Object.values(live.current.records).find((item) => item.name.toLowerCase() === wanted.toLowerCase());
          if (!found) throw new Error(`No record "${wanted}" shown here.`);
          if (command.action === "open") manager.open("record", found.name, found.id);
          key = `record:${found.id}`;
        } else if (command.window === "book") {
          const book = String(command.record ?? "");
          if (!book) throw new Error("Which book? Give its id (kraken_books list).");
          if (command.action === "open") manager.open("book", book, book);
          key = `book:${book}`;
        } else if (command.window === "sheet") {
          const wanted = String(command.record ?? "").toLowerCase();
          const record = sheets.find((item) => item.id === command.record || item.name.toLowerCase() === wanted);
          if (!record) throw new Error(`No character "${command.record ?? ""}".`);
          if (command.action === "open") manager.open("sheet", record.name, record.id);
          key = `sheet:${record.id}`;
        } else {
          const launcher =
            command.window === "themes"
              ? { kind: "themes" as const, title: "Themes" }
              : command.window === "decals"
                ? { kind: "decals" as const, title: "Background Decal" }
              : command.window === "wallpapers"
                ? { kind: "wallpapers" as const, title: "Desktop Wallpaper" }
                : command.window === "dice"
                  ? { kind: "dice" as const, title: "Dice" }
                  : command.window === "map"
                    ? live.current.mapTitle
                      ? { kind: "map" as const, title: live.current.mapTitle }
                      : (() => {
                          throw new Error("No map is open on the table.");
                        })()
                  : command.window === "gmicons"
                    ? { kind: "gmicons" as const, title: GM("GM Icon") }
                  : command.window === "towers"
                    ? { kind: "towers" as const, title: "Dice Tower" }
                  : command.window === "deathmarkers"
                    ? { kind: "deathmarkers" as const, title: "Death Markers" }
                  : command.window === "charselect"
                    ? { kind: "charselect" as const, title: "Character Selection" }
                  : command.window === "readaloud"
                    ? { kind: "readaloud" as const, title: "Read aloud" }
                  : command.window === "krits"
                    ? { kind: "krits" as const, title: "Critical Hits & Fumbles" }
                  : command.window === "cards"
                    ? cardsStore.settings().on
                      ? { kind: "cards" as const, title: "Cards" }
                      : (() => {
                          throw new Error("Ability cards are off at this seat: turn them on in Settings first.");
                        })()
                  : kinds.find((item) => entryId(item) === command.window || (item.kind === command.window && !item.payload)) ?? kinds.find((item) => item.kind === command.window);
          if (!launcher) throw new Error(`No window "${command.window ?? ""}". Kinds: ${kinds.map((item) => entryId(item)).join(", ")}, sheet.`);
          if (command.action === "open") manager.open(launcher.kind, launcher.title, "payload" in launcher ? launcher.payload : undefined);
          // (The window's own key: "characters" is the sidebar's Characters, Character Selection's window.)
          if ("payload" in launcher && launcher.payload) key = `${launcher.kind}:${launcher.payload}`;
          else key = launcher.kind;
        }
        if (command.action === "open") return { opened: key };
        if (!manager.windows.some((item) => item.key === key)) throw new Error(`${key} is not open.`);
        if (command.action === "close") manager.close(key);
        if (command.action === "dock") manager.dockBack(key);
        if (command.action === "minimize") manager.minimize(key);
        if (command.action === "restore") manager.restore(key);
        if (command.action === "popout" && !manager.popOut(key)) throw new Error("The window could not pop out.");
        return { [command.action]: key };
      }),
    [],
  );
  const myEntry = session.combat.entries.find((entry) => entry.mine && entry.id === session.combat.active) ?? null;
  const myTurn = Boolean(myEntry);
  // A player's turn coming round, on their screen alone (the GM runs every
  // turn): a bell, and a banner across the screen, each as they chose
  // (Settings > You at the table; kept with their name).
  const alerts = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const anyMapShown = useAnyMapShown();
  const wallpaperStyle = useWallpaperStyle(session);
  // The table theme (Settings > Look), or this seat's own override (Settings > You at the table).
  const theme = alerts.themeOverride === "default" ? "" : alerts.themeOverride || (session.options.theme ?? "");
  const frameStyle = alerts.themeOverride ? "" : (session.options.frameStyle ?? "");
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

  const [combatBarMode, setCombatBarMode] = useState(false);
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
                const opens = gm || (Boolean(me) && entry.owner === me);
                // Its holder away (/afk), idle or reconnecting: the portrait dims; a raised hand shows on it.
                const holder = entry.owner ? session.players.find((seat) => seat.role === "player" && seat.name === entry.owner) : undefined;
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
          <button type="button" className="ghost" onClick={() => session.leave()} title="Leave the table">
            <Icon name="leave" size={16} /> Leave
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

      <div className="desktop">
        <div className="desktop-surface" style={wallpaperStyle}>
          <div className="desktop-empty">
            <TableDecal session={session} />
            {scene || session.theater.activeActId || theaterPreviewId || (session.theater.landingEnabled && session.theater.landingActId) ? null : gm ? emptyGM : <p className="desktop-hint">{GM("The GM has not opened a map yet.")}</p>}
          </div>
          <TheaterStage
            session={session}
            hasMapOpen={Boolean(scene && windows.windows.some((w) => w.kind === "map" && !w.minimized))}
            previewActId={theaterPreviewId}
            onClearPreview={() => setTheaterPreviewId(null)}
            onOpenDirector={() => windows.open("theater", "Stage & Theater of the Mind")}
            onDropToBattleMap={dropToBattleMap}
          />
        </div>

        <Sidebar tools={tools} groups={groups} isOpen={entryOpen} onLaunch={launch} />

        <ChatDock session={session} />
        {/* Getting started and its tour: the GM's (setting up the table) or a player's own (player steps only), under
            every window. */}
        {gm ? <GettingStarted session={session} mapOpen={Boolean(scene)} /> : <PlayerGettingStarted session={session} />}
        <ClocksStrip session={session} />
        {gm ? <UndoToast session={session} /> : null}
        <TableToast session={session} mapOpen={Boolean(scene)} />
        <ReadyBanner session={session} />
        <ActionToasts session={session} />

        <div className="window-layer map-layer">
          {windows.windows
            .filter((item) => item.kind === "map")
            .map((item) => (
              // The map's window (FG's image window): behind every other window and the top portrait strip.
              <FloatingWindow key={item.key} item={item} link={scene ? mapLink : null}>
                {scene ? (
                  <div className="map-window">
                    <div className="scene-bar">{sceneBar}</div>
                    {scene}
                  </div>
                ) : (
                  <p className="desktop-hint">No map is open.</p>
                )}
              </FloatingWindow>
            ))}
        </div>

        <div className="window-layer">
          {windows.windows
            .filter((item) => item.kind !== "map")
            .map((item) => (
            <FloatingWindow key={item.key} item={item} link={linkOf(item)}>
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
      </div>
      <PlayerMenu session={session} menu={playerMenu.state} onClose={playerMenu.close} />
      <ReconnectBanner session={session} />
      <LevelUpDialog />
      <ApplyDialog />
      <AskHost />
      <QuickSearch session={session} />
      {dice.show ? (
        <Suspense fallback={null}>
          {/* FG's Limit rolls to chat window (DRMO), with optional per-seat override. */}
          {(typeof alerts.diceInChatLocal === "boolean" ? alerts.diceInChatLocal : Boolean((session.options as { diceInChat?: boolean }).diceInChat)) ? null : <DiceLayer holdSeconds={session.options.diceHold} naturalTests={rulesetFor(session.ruleset ?? "").naturalTests} />}
        </Suspense>
      ) : null}
      {/* Asked for whether or not 3D dice are shown: a roll waiting for its faces never waits unseen. */}
      <ManualDiceDialog />
    </div>
  );
}

// What the host said to this seat: a refusal or failure (it is in the chat log too), or, with no map
// open to show it, a notice such as "Campaign saved.". Gone after a few seconds, or on a click.
function healthOrbColor(entry: CombatEntry): string | null {
  const status = (entry.health?.status ?? "").toLowerCase();
  if (!status && !entry.health?.color && typeof entry.bar !== "number") return null;
  if (status.includes("dead") || status.includes("dying") || status.includes("unconscious") || entry.bar === 0) return "#363b42";
  if (entry.health?.color) return healthColor(entry.health) ?? entry.health.color;
  if (typeof entry.bar === "number") {
    if (entry.bar <= 0.25) return barColor(entry.bar, "#d93829");
    if (entry.bar <= 0.5) return barColor(entry.bar, "#e67324");
    if (entry.bar < 1) return barColor(entry.bar, "#d9b526");
  }
  return barColor(1, "#2fb344");
}

function effectBadge(label: string): { text: string; tone: "sleep" | "debuff" | "buff" | "info" } {
  const low = label.toLowerCase();
  if (/(unconscious|asleep|sleep|stunned|paralyzed|incapacitated)/.test(low)) return { text: "Zzz", tone: "sleep" };
  if (/(prone|restrained|grappled|slow|frightened|poisoned|blinded|deafened|charmed|exhaustion|cursed|disadv|hex|bane|bleed)/.test(low)) return { text: "↓", tone: "debuff" };
  if (/(bless|haste|shield|inspired|invisible|adv|rage|regen|ward|heroism|guidance)/.test(low)) return { text: "↑", tone: "buff" };
  return { text: label.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase() || "•", tone: "info" };
}

// FG's desktop combat mode strip: rich turn-order cards with faction square, name plate,
// animated circular portrait, active condition badges, initiative pill, health orb, round
// divider pillar, active-turn highlight, and a convenient Pass Turn arrow button at the end.
function CombatList({ session, onOpenSheet }: { session: Session; onOpenSheet?: (id: string, name: string) => void }) {
  const size = useSyncExternalStore(diceStore.subscribe, diceStore.settings).combatList ?? 6;
  const view = session.combat;
  const gm = session.role === "dm";
  if (!view || view.entries.length === 0 || size <= 0) return null;
  const limit = size;
  const order = view.entries.filter((entry) => !entry.delayed);
  const at = view.active ? Math.max(0, order.findIndex((entry) => entry.id === view.active)) : 0;
  const coming = order.slice(at);
  const acted = order.slice(0, at);
  const shown: (CombatEntry | "end")[] = view.round > 0 && acted.length > 0 ? [...coming, "end" as const, ...acted].slice(0, limit + 1) : coming.slice(0, limit);
  if (shown[shown.length - 1] === "end") shown.pop();
  const activeEntry = view.entries.find((entry) => entry.id === view.active);
  const canPass = gm || Boolean(activeEntry?.mine && view.round > 0);

  const portraitId = (entry: CombatEntry) => {
    const record = entry.recordId ? session.records[entry.recordId] : null;
    if (!record) return "";
    const p = record.data?.portrait || record.data?.token || record.data?.picture;
    return typeof p === "string" ? p : "";
  };
  const fallbackArt = (entry: CombatEntry) => {
    const record = entry.recordId ? session.records[entry.recordId] : null;
    return record && (record.data?.portrait || record.data?.token || record.data?.picture) ? session.recordArtUrl(record.id) : "";
  };

  return (
    <ol className="combat-list combat-cards" aria-label="Turn order" data-combat-list={limit}>
      {shown.map((entry) => {
        if (entry === "end") {
          return (
            <li key="end" className="combat-list-end" title={`Round ${view.round + 1} begins`} data-combat-list-end>
              <span>{view.round + 1}</span>
            </li>
          );
        }
        const isActive = entry.id === view.active && view.round > 0;
        const orb = healthOrbColor(entry);
        const activeEffects = (entry.effects ?? []).filter((ef) => !ef.inactive && !ef.skip);
        const artId = portraitId(entry);
        const artUrl = !artId ? fallbackArt(entry) : "";
        const tip = [
          `${entry.name}${isActive ? " (Acting now)" : ""}`,
          `Initiative: ${entry.initresult ?? 0}`,
          entry.health?.status ? `Status: ${entry.health.status}` : "",
          activeEffects.length ? `Effects: ${activeEffects.map((e) => e.label).join(", ")}` : "",
        ]
          .filter(Boolean)
          .join("\n");
        const canSheet = Boolean(entry.recordId && (gm || entry.mine));
        return (
          <li key={entry.id} className={["combat-list-entry", entry.faction, isActive ? "on" : ""].filter(Boolean).join(" ")} data-combat-list-entry={entry.name}>
            <button
              type="button"
              title={tip}
              onClick={() => {
                if (entry.tokenId) window.dispatchEvent(new CustomEvent("kraken:focus-token", { detail: entry.tokenId }));
                else if (canSheet && entry.recordId && onOpenSheet) onOpenSheet(entry.recordId, entry.name);
              }}
              onDoubleClick={() => {
                if (canSheet && entry.recordId && onOpenSheet) onOpenSheet(entry.recordId, entry.name);
              }}
            >
              <span className="cl-head">
                <i className={`cl-faction ${entry.faction || "neutral"}`} aria-hidden="true" />
                <span className="cl-name">{entry.name}</span>
              </span>
              <span className="cl-face">
                <span className="combat-list-initials" aria-hidden="true">
                  {entry.name
                    .split(/\s+/)
                    .map((word) => word[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                {artId ? <Picture session={session} id={artId} alt="" /> : artUrl ? <img src={artUrl} alt="" onError={(event) => (event.currentTarget.style.display = "none")} /> : null}
                {isActive ? <i className="chip-turn-ring" aria-hidden="true" /> : null}
              </span>
              {activeEffects.length > 0 ? (
                <span className="cl-effects" aria-hidden="true">
                  {activeEffects.slice(0, 3).map((ef) => {
                    const badge = effectBadge(ef.label);
                    return (
                      <i key={ef.id} className={`cl-ef ${badge.tone}`} title={ef.label}>
                        {badge.text}
                      </i>
                    );
                  })}
                </span>
              ) : null}
              <span className="cl-init" title={`Initiative ${entry.initresult ?? 0}`}>
                {entry.initresult ?? 0}
              </span>
              {orb ? <i className="cl-health-orb" style={{ background: orb }} title={entry.health?.status || "Health"} aria-hidden="true" /> : null}
            </button>
          </li>
        );
      })}
      {canPass ? (
        <li className="combat-pass-item">
          <button
            type="button"
            className="top-pass-turn combat-pass-btn"
            data-action="combat-pass-turn"
            title={view.round > 0 ? (gm ? "Next turn" : "Pass turn (End my turn)") : "Start combat"}
            aria-label={view.round > 0 ? (gm ? "Next turn" : "Pass turn") : "Start combat"}
            onClick={() => session.ct("next")}
          >
            <Icon name="next" size={18} />
          </button>
        </li>
      ) : null}
    </ol>
  );
}

// FG's Desktop: Combat actions and Interface actions (TOAST_COMBAT, TOAST_INTERFACE, this person's seconds): a note
// in the corner for each attack, damage, healing, save and effect this person sees in the chat, and for a record added
// or deleted (not a book's, copied in when it is made active; a burst is one note).
type ActionToast = { id: number; kind: "combat" | "record"; title: string; text: string; open?: { id: string; name: string } };
let toastCount = 0;
// A record's kind in the GM's words (not its type's id: "treasureparcel" is a parcel), as the sidebar's lists say it.
const RECORD_WORDS: Record<string, string> = { treasureparcel: "parcel", battle: "encounter", battlerandom: "random encounter", npc: "NPC", item: "item", table: "table", story: "story", note: "note", character: "character", image: "image", quest: "quest", effect: "effect", spell: "spell" };
const recordWord = (type: string) => RECORD_WORDS[type] ?? type.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
function ActionToasts({ session }: { session: Session }) {
  const settings = useSyncExternalStore(diceStore.subscribe, diceStore.settings);
  const [toasts, setToasts] = useState<ActionToast[]>([]);
  // The chat lines already seen, by when, who and what (not the time alone: a player's clock may differ from the
  // GM's; not the line object: a damage card's update replaces it).
  const seen = useRef<Set<string> | null>(null);
  const keyOf = (line: { at: number; from: string; text?: string; roll?: { label?: string } }) => `${line.at}|${line.from}|${line.roll?.label ?? line.text ?? ""}`;
  const known = useRef<Map<string, { id: string; name: string; type: string }> | null>(null);
  const windows = useWindows();
  const show = (kind: ActionToast["kind"], title: string, text: string, seconds: number, open?: ActionToast["open"]) => {
    if (!seconds) return;
    const id = ++toastCount;
    setToasts((now) => [...now, { id, kind, title, text, ...(open ? { open } : {}) }].slice(-4));
    window.setTimeout(() => setToasts((now) => now.filter((item) => item.id !== id)), seconds * 1000);
  };
  // Combat: the chat's new lines.
  useEffect(() => {
    if (!seen.current) {
      seen.current = new Set(session.chat.map(keyOf));
      return;
    }
    const fresh = session.chat.filter((line) => !seen.current?.has(keyOf(line)));
    for (const line of fresh) seen.current.add(keyOf(line));
    if (seen.current.size > 2000) seen.current = new Set(session.chat.map(keyOf));
    if (!fresh.length) return;
    for (const line of fresh.slice(-4)) {
      const label = String(line.roll?.label ?? "");
      const tag = /^\[(ATTACK|DAMAGE|HEAL|SAVE|EFFECT|CONCENTRATION)\]/i.exec(label)?.[1] ?? /^\[(EFFECT)\]|^Effect \[/.exec(line.text ?? "")?.[0];
      if (!tag) continue;
      const words = label ? `${label.replace(/\[(?:TYPE|MANUAL)[^\]]*\]/g, "").replace(/\s+/g, " ").trim()}${line.roll ? ` = ${line.roll.total}` : ""}` : String(line.text ?? "");
      const secs = settings.toastCombat ?? 0;
      if (secs > 0) rolling.whenSettled(() => show("combat", line.from, words.slice(0, 160), secs));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.chat]);
  // Records: added or deleted (the campaign's own; a book's copied in on activation are not news).
  useEffect(() => {
    const now = new Map(Object.values(session.records).filter((record) => !record.source).map((record) => [record.id, { id: record.id, name: record.name, type: record.type }]));
    const before = known.current;
    known.current = now;
    if (!before) return;
    const added = [...now.entries()].filter(([id]) => !before.has(id)).map(([, record]) => record);
    const gone = [...before.entries()].filter(([id]) => !now.has(id)).map(([, record]) => record);
    // "New parcel: Shipwreck Treasure Hoard" (a click opens it); "Deleted note: Old plans".
    const say = (list: { id: string; name: string; type: string }[], verb: string) => {
      if (!list.length) return;
      const one = list.length === 1 ? list[0] : null;
      show("record", one ? `${verb} ${recordWord(one.type)}:` : verb, one ? one.name : list.length > 3 ? `${list.length} records` : list.map((record) => `${recordWord(record.type)} ${record.name}`).join(", "), settings.toastInterface ?? 3, verb === "New" && one ? { id: one.id, name: one.name } : undefined);
    };
    say(added, "New");
    say(gone, "Deleted");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.records]);
  if (!toasts.length) return null;
  return (
    <div className="action-toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <p key={toast.id} className={`action-toast ${toast.kind}`} data-action-toast={toast.kind}>
          <b>{toast.title}</b>{" "}
          {toast.open ? (
            <button type="button" className="link action-toast-open" title={`Open ${toast.open.name}`} onClick={() => windows.open("record", toast.open!.name, toast.open!.id)}>
              {toast.text}
            </button>
          ) : (
            toast.text
          )}
        </p>
      ))}
    </div>
  );
}

// FG's Desktop: Restore windows on start (WSAV, this person's, on): the windows open at this table, kept in this
// browser for this person; opened again when they come back (the map is the table's own, opened by itself).
function useReopenWindows(session: Session, manager: ReturnType<typeof useWindows>) {
  const reopen = useSyncExternalStore(diceStore.subscribe, diceStore.settings).reopenWindows !== false;
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const table = session.hostInfo?.campaignId ?? session.remoteLabel ?? "";
  const key = me && table ? `kraken-open-windows:${encodeURIComponent(table)}:${encodeURIComponent(me)}` : "";
  const restored = useRef("");
  useEffect(() => {
    if (!key || restored.current === key) return;
    restored.current = key;
    if (!reopen) return;
    try {
      const list = JSON.parse(window.localStorage.getItem(key) ?? "[]") as { kind: string; title: string; payload?: string; minimized?: boolean }[];
      for (const item of Array.isArray(list) ? list.slice(0, 40) : []) {
        if (!item || typeof item.kind !== "string" || item.kind === "map") continue;
        manager.open(item.kind as never, String(item.title ?? ""), item.payload);
        // A window left minimized (tucked in the tray) comes back minimized, not open in front.
        if (item.minimized) manager.minimize(item.payload ? `${item.kind}:${item.payload}` : item.kind);
      }
    } catch {
      /* nothing kept */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    for (const item of manager.windows) {
      if ((item.kind !== "note" && item.kind !== "record" && item.kind !== "sheet") || !item.payload) continue;
      const live = session.records[item.payload]?.name;
      if (live && live !== item.title) manager.setTitle(item.key, live);
    }
  }, [manager.windows, manager.setTitle, session.records]);
  const reopenSnapshot = useMemo(
    () => JSON.stringify(manager.windows.filter((item) => item.kind !== "map").map((item) => ({ kind: item.kind, title: item.title, ...(item.payload ? { payload: item.payload } : {}), ...(item.minimized ? { minimized: true } : {}) }))),
    [manager.windows],
  );
  const lastSavedSnapshot = useRef("");
  useEffect(() => {
    if (!key || restored.current !== key || reopenSnapshot === lastSavedSnapshot.current) return;
    lastSavedSnapshot.current = reopenSnapshot;
    try {
      window.localStorage.setItem(key, reopenSnapshot);
    } catch {
      /* not kept */
    }
  }, [reopenSnapshot, key]);
}

// A ready check the GM called: until this player answers I'm back, a banner at the top of their screen (chat may be closed
// or scrolled while they were away).
function ReadyBanner({ session }: { session: Session }) {
  if (session.role === "dm") return null;
  const me = session.players.find((seat) => seat.id === session.selfId)?.name ?? "";
  const ready = [...session.chat].reverse().find((line) => line.ready)?.ready;
  if (!me || !ready?.open || !ready.waiting.includes(me)) return null;
  return (
    <div className="ready-banner" role="alert" data-ready-banner>
      <span>The GM asks: are you back at the table?</span>
      <button type="button" className="play-button" data-action="ready-back" onClick={() => session.tableCommand({ type: "ready-back", id: ready.id })}>
        I'm back
      </button>
    </div>
  );
}

function TableToast({ session, mapOpen }: { session: Session; mapOpen: boolean }) {
  const { error, clearError } = session;
  const notice = mapOpen ? null : session.notice;
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(clearError, 6000);
    return () => clearTimeout(timer);
  }, [error, clearError]);
  if (!error && !notice) return null;
  return (
    <div className={`table-toast${error ? " is-error" : ""}`} role={error ? "alert" : "status"} data-table-toast={error ? "error" : "notice"} onClick={error ? clearError : undefined}>
      {error ?? notice}
    </div>
  );
}

// How long this sitting has run: since the table opened on this screen, kept across a reload of the page.
function SessionClock() {
  const [now, setNow] = useState(() => Date.now());
  const [start] = useState(() => {
    const kept = Number(sessionStorage.getItem("kraken-session-start"));
    if (Number.isFinite(kept) && kept > 0 && Date.now() - kept < 24 * 3600 * 1000) return kept;
    const at = Date.now();
    sessionStorage.setItem("kraken-session-start", String(at));
    return at;
  });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => () => sessionStorage.removeItem("kraken-session-start"), []);
  const minutes = Math.max(0, Math.floor((now - start) / 60000));
  const shown = `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  return (
    <span className="session-clock" data-session-minutes={minutes} title={`This session has run ${Math.floor(minutes / 60)} h ${minutes % 60} min (since the table opened)`}>
      <Icon name="hourglass" size={13} /> {shown}
    </span>
  );
}
