import { createMapReader } from "../../shared/map/stream.mjs";
import { askConfirm } from "../ui/Ask";
import { useCallback, useEffect, useRef, useState } from "react";
import { adoptAccountUi, accountUiChanged } from "./accountUi";
import { dicePacks } from "../dice/dicePacks";
import type { MapScene } from "../table/MapView";
import { sound, type Soundscape } from "../sound/soundEngine";
import { rulesetFor } from "../../shared/rulesets/registry.mjs";
import { registerPackGame } from "../../shared/packgame/register.mjs";
import { diceStore, rolling, shadow, throwIntent, type DiceThrow } from "../dice/diceStore";
import { rulerStore } from "../table/Ruler";
import { exploredStore } from "../table/explored";
import { setItemUser } from "../effects/drops";
import { GM } from "../ui/gmTitle";
import { speakingAs } from "../ui/chat/voice";
import { createSessionRequests } from "./requests";
import { useScenePublisher } from "./useScenePublisher";
import { EMPTY_THEATER, type TheaterState } from "../theater/theaterData";
import type { CombatVfxEvent, TableCombatVfxOptions } from "../table/combatVfxPrefs";
import { type ViewPull, type TokenHealth, type MapToken, type TrackedEffect, type TemplateAsk, type SceneLightRecord, type TableMap, type LibraryItem, type Ping, type Float, type Bubble, EMPTY_MAP, type NetScene, toPlayerScene } from "./mapState";
import type { ModifierStack, DamageCard, ChatReady, ChatLine, ChatPrompt, ReadAloud, RollMode, ChatSend, QuickSlot } from "./chatTypes";
import type { ShownImage, BookShelf, BookContents, BookBlock, PageSounds } from "./bookTypes";
import { type HostInfo, type JoinMessage, savedSignIn, forgetSignIn, keepSignIn, relayTarget, endpoint, cleanAddress, checkPort, plainError } from "./connection";

export type { ViewPull, TokenHealth, MapToken, MapSound, MoveRequest, MapRegion, TrapInfo, HeldToken, TrackedEffect, MapTemplate, TemplateAsk, MapLight, MapSeeing, SceneLightRecord, MapSettings, MapDoor, WallKind, EditWall, MapVfxPropKind, MapVfxProp, TableMap, MapTile, MapLabel, MapGroup, LibraryItem, MapMask, Ping, Float, Bubble, DeathMarker, MapDrawing, MapFx } from "./mapState";
export type { RollTerm, RollMod, RollResult, ModifierStack, DamageCard, ChatKind, ChatVote, ChatReady, ChatLine, ChatPrompt, ReadAloud, RollMode, ChatSend, QuickSlot, KrakenLink } from "./chatTypes";
export type { ShownImage, BookShelf, BookInfo, BookPageRef, BookContents, BookBlock, BookPage, BookSoundRef, PageSounds } from "./bookTypes";
export { type HostInfo, type SignIn, savedSignIn, forgetSignIn, cleanAddress } from "./connection";

// afk: away (/afk); idle: no input for a while; hand: a raised hand; lost: the connection dropped, a reconnect awaited.
export type Seat = { id: string; name: string; role: "dm" | "player"; afk?: boolean; idle?: boolean; hand?: boolean; lost?: boolean };

// The GM's Ban list (kept with the campaign).
export type Ban = { name: string; address: string; at: number };

// A line drawn on the map, for everyone (by "" is the GM's).
export type CalendarNote = { id: string; year: number; day: number; by: string; color: string | null; text: string; shown: boolean; at: number };

// Progress clocks on the table (clocks.cjs) and the GM's Score panel (Forged in the Dark).
export type TableClock = { id: string; name: string; segments: number; filled: number; kind: string; shown: boolean; rival: string; after: string; note: string; locked: boolean };
export type ScoreState = { phase: "free" | "score" | "downtime"; position: string; effect: string; target: string; targetTier: number; plan: string; detail: string; engagement: { result: string; highest: number; dice: number; position: string } | null };
export type ClocksView = { clocks: TableClock[]; score: ScoreState };

// A holiday on its days (FG's): month 0-based, day 1-based, days long; builtin: the calendar's own, else the GM's.
export type CalendarHoliday = { id?: string; name: string; month: number; monthName?: string; day: number; days: number; builtin?: boolean };
export type CalendarView = { id: string; year: number; day: number; hour: number; minute: number; today: string; calendars: { id: string; name: string }[]; notes: CalendarNote[]; holidays?: CalendarHoliday[]; moons?: { name: string; phase: string; dayOfCycle: number; cycle: number }[] };

// The table's own options, set by the GM (electron/tableServer.cjs savedOptions).
export type SoundTrigger = { id: string; name: string; on: string; match: string; result: string; sound: string; enabled: boolean; pack?: string };

// A sound pack read (Documents/Maelstrom VTT/Sound Packs): its manifest, its sounds, its credits and how many triggers it carries.
export type SoundPackInfo = { file: string; id?: string; name?: string; title?: string; author?: string; blurb?: string; sounds: number; credits?: string; triggers?: number };

export type SoundItem = { id: string; kind: string; group: string; name: string };
export type SoundLibrary = { sounds: SoundItem[]; groups: { id: string; count: number }[]; folder: string; triggers?: SoundTrigger[]; packTriggers?: SoundTrigger[]; packs?: SoundPackInfo[] };

// Bookkeeping, each part the GM may switch off (electron/bookkeeping.cjs); variant: 5E variant encumbrance.
export type BookkeepingOptions = { ammo: boolean; consumables: boolean; rations: boolean; light: boolean; encumbrance: boolean; variant: boolean };
export type TorchTimerItem = { tokenId: string; name: string; light: string; totalMs: number; leftMs: number };
export type TorchesState = { items: TorchTimerItem[]; paused: boolean; syncedAt: number };
export type TableOptions = { turnTimer?: number; turnTimerEnd?: boolean; torchTimer?: number; partyDetails?: boolean; partyCarried?: boolean; groupNames?: Record<string, string[]>; recordGroups?: Record<string, string>; partyVision?: boolean; decalFit?: "center" | "fill" | "fit"; partyShown?: "all" | "active"; healthGm?: string; effectsGm?: string; effectsNpc?: string; effectsPc?: string; facingIndicator?: boolean; tokenFill?: "80" | "100"; initIndicator?: "glow" | "ring" | "off"; tokenShape?: "circle" | "square" | "hex" | "none"; paused?: boolean; towerReveal: boolean; towerExternal?: boolean; towerStyle?: string; towerScale?: number; allowPlayerManualDice?: boolean; diceTray?: "all" | string[]; deathMarkers?: { on: boolean; default: string; byType: Record<string, string> }; motd?: { text: string; links: QuickSlot[] }; decal: string; wallpaper: string; wallpaperFit?: WallpaperFit; gmIcon: string; soundHidden: "off" | "combat" | "all"; soundRepeat: number; diceHold?: number; tokenEffects?: "full" | "icons" | "off"; combatVfx?: TableCombatVfxOptions; playerEffects?: "none" | "lights" | "conditions" | "all"; playerEffectsOn?: "party" | "self"; autoApply?: boolean; languages?: string[]; currencies?: string[]; currencyInfo?: Record<string, { weight?: number; value?: number }>; modifierPresets?: { label: string; value: number }[]; theme?: string; frameStyle?: string; themeColors?: { accent?: string; panel?: string; edge?: string; text?: string; muted?: string } | null; customThemeId?: string; bookkeeping?: BookkeepingOptions; wizard35?: Wizard35Options; wizard2e?: Wizard2eOptions; wizardCc?: WizardCcOptions; wizard5e?: Wizard5eOptions; wizardBf?: WizardBfOptions; xpMode?: "bank" | "immediate"; rules?: Record<string, string | boolean> };

// The D&D 3.5E character wizard's options (the GM's, as FG's KrakenCharWizard35E).
export type Wizard35Options = { methods: number[]; rollLock: boolean; lowReroll: boolean; vault: boolean };

// The AD&D 2E character wizard's options (the GM's): ability rolls once only, the PHB methods allowed, gold above 1st level.
export type Wizard2eOptions = { rollLock: boolean; methods: number[]; gold: "phb" | "perlevel" | "xlevel" };
export type WizardCcOptions = { methods: string[]; rollLock: boolean; maxHpFirstLevel?: boolean };
export type Wizard5eOptions = { methods: string[]; rollLock: boolean };
export type WizardBfOptions = { methods: string[]; rollLock: boolean; maxHpFirstLevel?: boolean };
export type DecalItem = { id: string; name: string; group: string; ruleset?: string };
export type WallpaperFit = "fill" | "fit" | "stretch" | "tile" | "center";
export type PictureKind = "decal" | "wallpaper" | "gmicon" | "tile" | "tower";

// The combat tracker as the host shows it to this seat (electron/combat.cjs viewFor).
// A character's face as everyone is told it (FG's character list).
// A player's account as the GM is shown it (never a password).
export type PlayerAccount = { name: string; createdAt: number; seenAt: number | null; devices: number; seated: boolean };
export type RosterEntry = { id: string; name: string; owner: string; released?: boolean; online: boolean; portrait: string | null; species: string; classes: string; level: number };

export type CombatEntry = {
  // Its reaction spent this round (FG 5E's React? box).
  reacted?: boolean;
  // The GM's: an NPC's actions marked used (FG 5E's [USED]; a recharge power rolls back).
  spent?: string[];
  // 5E: death saves of a Dying character.
  deathsaves?: { success: number; failure: number };
  id: string;
  recordId: string | null;
  tokenId: string | null;
  name: string;
  faction: "friend" | "neutral" | "foe" | "none";
  initresult: number;
  init?: number;
  hidden: boolean;
  owner: string;
  mine: boolean;
  // Its status words (empty when the GM's Settings show players none of a creature's health).
  health: TokenHealth;
  // What is left of its hit points, 0..1 (a bar, when the Settings show players a bar).
  bar?: number;
  // Delaying (the row's Delay), out of the order until its Act now.
  delayed?: boolean;
  hp?: number;
  wounds?: number;
  temp?: number;
  ac?: number;
  effects: TrackedEffect[];
  targets: string[];
  attacks?: { key: string; name: string; bonus: number; bonuses?: number[]; thaco?: number; damage: string }[];
  /** AD&D 2E and Basic Fantasy: the level this character turns undead at. */
  turns?: number;
  /** Basic Fantasy: a monster's morale score (the GM's view). */
  morale?: number;
  /** A starship (the 2d6 games): its weapons and who mans them. */
  ship?: { record: string; thrust: number; criticals: Record<string, number>; weapons: { key: string; name: string; damage: string; range: string; gunner: string; gunnerName: string; mine: boolean; disabled: boolean }[] };
  powers?: { key: string; name: string; uses: number; used: number; damage: string; save: string }[];
  /** Cairn: STR now and its maximum, a detachment, a lost first turn. */
  cairn?: { str: number; max: number; detachment: number; lostTurn: number };
  /** Ironsworn and Starforged: a foe's rank, progress (ticks) and harm; a character's initiative (in control), momentum, health and spirit. */
  iron?: { rank?: string; ticks?: number; harm?: number; defeated?: boolean; control?: boolean; momentum?: number; health?: number; spirit?: number };
  /** Fate: stress boxes, consequences, a hit waiting to be absorbed (its options), taken out or conceded. */
  fate?: FateEntry;
};
export type FateEntry = {
  out: string;
  tracks?: { key: string; label: string; boxes: { value: number; marked: boolean }[] }[];
  consequences?: { key: string; label: string; value: number; text: string }[];
  pending?: { shifts: number; track: string; by: string; options: { index: number; words: string; box: number; consequences: string[] }[] };
  fatepoints?: number;
  kind?: string;
  aspects?: string[];
  taken: number;
};
export type CombatView = { round: number; active: string | null; entries: CombatEntry[]; timer?: TurnTimer };

// The turn timer (the table option turnTimer): the seconds a turn has and the milliseconds left as the host sent it;
// endsAt is this browser's own clock, set as the message arrives (no two clocks need agree).
export type TurnTimer = { seconds: number; left: number; endAtZero?: boolean; endsAt?: number };
const withClock = (view: CombatView): CombatView => (view.timer ? { ...view, timer: { ...view.timer, endsAt: Date.now() + view.timer.left } } : view);
export type Visibility = "gm" | "owner" | "all" | string[];

// The host's content requests (electron/content.cjs), each with its agent tool.
export type ContentRequest = "record-copy" | "record-revert" | "story" | "table-roll" | "identify" | "encounter" | "parcel" | "quest" | "chat-log" | "npc-import" | "item-forge" | "race-import" | "item-import" | "module-export" | "party-bastion" | "module-set" | "character-apply" | "shop" | "foundry-import";
export type TableRecord = {
  id: string;
  type: string;
  name: string;
  owner: string;
  // gm, owner, all, or the players it is shared with by name.
  visibility: Visibility;
  // The book (module) it came from, if any.
  source?: string;
  data: Record<string, unknown>;
  updatedAt: number;
};
export type RecordInput = { type: string; name?: string; owner?: string; visibility?: TableRecord["visibility"]; data?: unknown; id?: string };
export type RecordPatch = { name?: string; owner?: string; visibility?: TableRecord["visibility"]; data?: unknown };

export function useSession() {
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [role, setRole] = useState<"dm" | "player" | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [hostInfo, setHostInfo] = useState<HostInfo | null>(null);
  const [remoteLabel, setRemoteLabel] = useState("");
  const [players, setPlayers] = useState<Seat[]>([]);
  // FG's character list: every character at the table (the portrait bar, Character Selection).
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  // The GM's: players' accounts, and what the last account action said.
  const [accounts, setAccounts] = useState<{ list: PlayerAccount[]; note: string; error: string }>({ list: [], note: "", error: "" });
  const [map, setMap] = useState<TableMap>(EMPTY_MAP);
  const [party, setParty] = useState<import("../party/PartySheet").PartyView | null>(null);
  const [krits, setKrits] = useState<Record<string, string> | null>(null);
  // FG's Library lists, as the host sends them (module|kind -> items).
  const [library, setLibrary] = useState<Record<string, LibraryItem[]>>({});
  const [combat, setCombat] = useState<CombatView>({ round: 0, active: null, entries: [] });
  // The campaign's calendar: today, the time, and the notes this seat may read.
  const [calendar, setCalendar] = useState<CalendarView | null>(null);
  const [clocks, setClocks] = useState<ClocksView>({ clocks: [], score: { phase: "free", position: "risky", effect: "standard", target: "", targetTier: 0, plan: "", detail: "", engagement: null } });
  const [theater, setTheater] = useState<TheaterState>(EMPTY_THEATER);
  const [combatVfx, setCombatVfx] = useState<CombatVfxEvent[]>([]);
  const [torches, setTorches] = useState<TorchesState>({ items: [], paused: false, syncedAt: Date.now() });
  const [readAloudNow, setReadAloudNow] = useState<ReadAloud | null>(null);
  // The read-alouds of this sitting, oldest first (the Read aloud window lists them).
  const [readAloudLog, setReadAloudLog] = useState<ReadAloud[]>([]);
  // When the GM last read Maelstrom's folders again (Folders > Refresh): lists of books and art are fetched anew.
  const [contentAt, setContentAt] = useState(0);
  const [soundscape, setSoundscape] = useState<Soundscape>({ ambience: [], music: null });
  // The campaign's ruleset ("Castles & Crusades", "D&D 5E", "Worldbuilding"): it picks the sheet.
  const [ruleset, setRuleset] = useState("");
  const rulesetNow = useRef("");
  rulesetNow.current = ruleset;
  const roleNow = useRef(role);
  roleNow.current = role;
  const optionsNow = useRef<TableOptions>({ towerReveal: false, decal: "kraken", wallpaper: "", gmIcon: "", soundHidden: "combat", soundRepeat: 1 });
  const canManualDice = () => Boolean(diceStore.settings().manualDice && (roleNow.current === "dm" || optionsNow.current.allowPlayerManualDice));
  // FG's manual entry for the sheet's and the tracker's rolls (this person's "Type in my own dice"): the faces of the
  // ruleset's own die (its manualDie; two with advantage or disadvantage) asked first, sent with the roll; cancelled,
  // no roll.
  const manualFor = (kind: string) => {
    const game = rulesetFor(rulesetNow.current);
    return canManualDice() && game.manualDie && (!game.manualKinds || game.manualKinds.includes(kind)) ? game.manualDie : "";
  };
  const withManual = (kind: string, advantage: unknown, go: (manual?: number[]) => void) => {
    const die = manualFor(kind);
    if (!die) return void go();
    // Two with advantage or disadvantage (asked, or the ADV or DIS key on, not both).
    const keys = modifiersNow.current.keys ?? [];
    const two = Boolean(advantage) || keys.includes("adv") !== keys.includes("dis");
    const formula = two && /^1d/.test(die) ? `2${die.slice(1)}` : die;
    void import("../dice/ManualDice").then(({ manualDice }) => manualDice.ask(formula).then((values) => values !== null && go(values.length ? values : undefined)));
  };
  // The GM's: the open scene's own sound, if it has one.
  const [sceneSound, setSceneSound] = useState<{ sceneId: string | null; kept: Soundscape | null }>({ sceneId: null, kept: null });
  const [bookSounds, setBookSounds] = useState<Record<string, PageSounds>>({});
  // "book|page" -> when it was last changed (a page the GM edited: open copies read it again).
  const [bookPageStamps, setBookPageStamps] = useState<Record<string, number>>({});
  const [bookContentsStamps, setBookContentsStamps] = useState<Record<string, number>>({});
  const [quickSlots, setQuickSlotsState] = useState<(QuickSlot | null)[]>(Array(48).fill(null));
  const [modifiers, setModifiers] = useState<ModifierStack>({ slots: [], keys: [], total: 0 });
  const modifiersNow = useRef(modifiers);
  modifiersNow.current = modifiers;
  const [bookShelf, setBookShelf] = useState<BookShelf>({ active: [], shared: [], images: [] });
  // The last picture the GM showed the players (a player's screen opens it).
  const [imageShown, setImageShown] = useState<{ id: string; at: number } | null>(null);
  const [soundTriggers, setSoundTriggers] = useState<SoundTrigger[]>([]);
  // The sound packs' own triggers (tried before the GM's), each on or off as the GM switched it.
  const [soundPackTriggers, setSoundPackTriggers] = useState<SoundTrigger[]>([]);
  const [options, setOptions] = useState<TableOptions>({ towerReveal: false, decal: "kraken", wallpaper: "", gmIcon: "", soundHidden: "combat", soundRepeat: 1 });
  optionsNow.current = options;
  const [pings, setPings] = useState<Ping[]>([]);
  const [floats, setFloats] = useState<Float[]>([]);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  // How many times the GM has shared the map (each one opens the map window).
  const [mapShared, setMapShared] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [templateAsk, setTemplateAsk] = useState<TemplateAsk | null>(null);
  // The connection dropped: trying again (attempt, and when the next try is), the table kept on screen meanwhile.
  const [reconnecting, setReconnecting] = useState<{ attempt: number; at: number } | null>(null);
  // The GM's Ban list; the bells rung for this player (each one a chime and a flash); raised hands the GM is told of.
  const [bans, setBans] = useState<Ban[]>([]);
  const [bell, setBell] = useState<{ id: number; from: string } | null>(null);
  const [handRaised, setHandRaised] = useState<{ id: number; name: string } | null>(null);
  // The GM pulled the players' maps to a place; the GM shared a map (its name, for the title card).
  const [viewPull, setViewPull] = useState<ViewPull | null>(null);
  const [mapShareName, setMapShareName] = useState("");
  // FG's "GM is typing" (players'): on while the GM's entry has words; it lapses after a few seconds unless renewed.
  const [gmTyping, setGmTyping] = useState(false);
  const gmTypingTimer = useRef<number | null>(null);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [playerScene, setPlayerScene] = useState<MapScene | null>(null);
  const [records, setRecords] = useState<Record<string, TableRecord>>({});
  const socketRef = useRef<WebSocket | null>(null);
  const [requests] = useState(() => createSessionRequests(socketRef));
  const generation = useRef(0);
  const roleRef = useRef(role);
  const publish = useScenePublisher(socketRef, roleRef);
  const playersRef = useRef(players);
  const pingCounter = useRef(0);
  const assetRef = useRef("");
  const originRef = useRef("");
  const intentional = useRef(false);
  // The last join that seated us (its host token, the table's password), to sit down again after a drop.
  const lastJoin = useRef<{ url: string; join: JoinMessage; label: string; origin: string; role: "dm" | "player" } | null>(null);
  // The account token the host gave this seat (kept here too: a browser that keeps nothing still reconnects).
  const accountToken = useRef("");
  const retryTimer = useRef<number | undefined>(undefined);
  const reconnectRef = useRef<(() => void) | null>(null);
  const bellCounter = useRef(0);
  const stateRef = useRef({ role, selfId, players, map, chat, playerScene, records });
  roleRef.current = role;
  playersRef.current = players;
  stateRef.current = { role, selfId, players, map, chat, playerScene, records };

  const applyMap = useCallback((next: TableMap | undefined) => {
    if (!next || typeof next !== "object") {
      setMap(EMPTY_MAP);
      return;
    }
    // Token pictures are served by the host, under this seat's asset token.
    const tokens = (next.tokens ?? []).map((token) => (token.art && token.art.startsWith("/") ? { ...token, art: `${originRef.current}${token.art}` } : token));
    const tiles = (next.tiles ?? []).map((tile) => (tile.url && tile.url.startsWith("/") ? { ...tile, url: `${originRef.current}${tile.url}` } : tile));
    setMap({ ...EMPTY_MAP, ...next, tokens, tiles });
  }, []);

  const reset = useCallback(() => {
    setConnected(false);
    setConnecting(false);
    setRole(null);
    setSelfId(null);
    setPlayers([]);
    setRoster([]);
    setMap(EMPTY_MAP);
    setParty(null);
    setCombat({ round: 0, active: null, entries: [] });
    setPings([]);
    setChat([]);
    setPlayerScene(null);
    setRecords({});
    requests.close("The table closed.");
    setHostInfo(null);
    setRemoteLabel("");
    roleRef.current = null;
    window.clearTimeout(retryTimer.current);
    setReconnecting(null);
    setBans([]);
    setViewPull(null);
    // What the next table does not always send again on sitting down: nothing of this one's left over.
    setAccounts({ list: [], note: "", error: "" });
    setKrits(null);
    setLibrary({});
    setImageShown(null);
    setSoundTriggers([]);
    setSoundPackTriggers([]);
    setTemplateAsk(null);
    setFloats([]);
    setBubbles([]);
    if (gmTypingTimer.current) window.clearTimeout(gmTypingTimer.current);
    setGmTyping(false);
    if (typeof window !== "undefined") window.dispatchEvent(new Event("kraken:table-left"));
    setSceneSound({ sceneId: null, kept: null });
    setBookSounds({});
    setBookPageStamps({});
    setBookContentsStamps({});
    setSoundscape({ ambience: [], music: null });
    setCalendar(null);
    setClocks({ clocks: [], score: { phase: "free", position: "risky", effect: "standard", target: "", targetTier: 0, plan: "", detail: "", engagement: null } });
    setTheater(EMPTY_THEATER);
    setCombatVfx([]);
    setTorches({ items: [], paused: false, syncedAt: Date.now() });
    setBookShelf({ active: [], shared: [], images: [] });
    setQuickSlotsState(Array(48).fill(null));
    setModifiers({ slots: [], keys: [], total: 0 });
    setOptions({ towerReveal: false, decal: "kraken", wallpaper: "", gmIcon: "", soundHidden: "combat", soundRepeat: 1 });
    setBell(null);
    setHandRaised(null);
    setNotice(null);
    setMapShareName("");
    setRuleset("");
    assetRef.current = "";
    originRef.current = "";
    accountToken.current = "";
    diceStore.disconnect();
    // Left for good (or sent back to Join): the table's music, ambience and placed sounds stop, and its
    // read-aloud passages go with it (a reconnect to the same table keeps them: it never comes here).
    sound.leaveTable();
    setReadAloudNow(null);
    setReadAloudLog([]);
    lastJoin.current = null;
  }, []);

  const connect = useCallback(
    (url: string, join: JoinMessage, label: string, origin: string) => {
      intentional.current = false;
      const gen = ++generation.current;
      rolling.reset();
      originRef.current = origin;
      return new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(url);
        socketRef.current = socket;
        let settled = false;
        let opened = false;
        // Seated at the table (its "ok" came): only then does a close mean a drop to come back from.
        let seated = false;
        // Why the host sent this seat away (kicked, signed in elsewhere): kept past the close.
        let sentAway = "";
        const readMap = createMapReader(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "map-resync" }));
        });
        let lastMapPosSig = "";
        // Every map message counted: one held back while dice land is applied only if no newer one came meanwhile
        // (a held, older map once landed on a newer one: a player's token vanished until the next update).
        let mapSeq = 0;
        let combatSeq = 0;
        const timer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          socket.close();
          reject(new Error(GM(`No table answered at ${label} in time. Check that the GM has pressed Play and that the address and port match. From another computer, the GM's firewall must allow Maelstrom VTT.`)));
        }, 8000);

        // refused: the table said no (a wrong password, a ban): trying again would not help.
        const fail = (message: string, refused = false) => {
          if (settled) return;
          settled = true;
          intentional.current = true;
          window.clearTimeout(timer);
          socket.close();
          reject(Object.assign(new Error(message), { refused }));
        };

        socket.onmessage = (event) => {
          if (generation.current !== gen) return;
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          } catch {
            return;
          }
          if (msg.type === "no") {
            // The account would not take this browser's token (a new password, signed out elsewhere): forget it.
            if (msg.account === "password") forgetSignIn(label);
            fail(typeof msg.reason === "string" ? GM(msg.reason) : "Wrong password.", !msg.retry);
            return;
          }
          if (msg.type === "ok" && !settled) {
            settled = true;
            seated = true;
            window.clearTimeout(timer);
            const you = msg.you as Seat & { assetToken?: string; accountToken?: string };
            // Signed in: this browser keeps the token, not the password.
            if (you.accountToken) keepSignIn(label, { name: you.name, token: you.accountToken });
            accountToken.current = you.accountToken ?? "";
            lastJoin.current = { url, join, label, origin, role: you.role };
            if (Array.isArray(msg.bans)) setBans(msg.bans as Ban[]);
            // Their layout and interface settings, kept with their account: onto this screen before the desktop draws.
            adoptAccountUi((msg.prefs as { ui?: unknown } | undefined)?.ui, (ui) => {
              const open = socketRef.current;
              if (open && open.readyState === WebSocket.OPEN) open.send(JSON.stringify({ type: "prefs", patch: { ui } }));
            });
            assetRef.current = you.assetToken ?? "";
            // Sounds come from the host, for this seat.
            sound.setSource((id) => `${originRef.current}/sound/file?token=${assetRef.current}&id=${encodeURIComponent(id)}`);
            // The GM's dice packs (Documents/Maelstrom VTT/Dice): more sets for this seat to choose from.
            void dicePacks.connect(originRef.current, assetRef.current);
            // The games the GM's packs define (shared/packgame), registered before the campaign's game is set: a
            // campaign of one finds its manifest.
            for (const game of Array.isArray(msg.games) ? msg.games : []) {
              try {
                registerPackGame(game);
              } catch {
                /* a definition this seat cannot read: its game falls back */
              }
            }
            // The campaign's game, by its name (a string, or none).
            const campaignGame = msg.ruleset;
            setRuleset(typeof campaignGame === "string" ? campaignGame : "");
            if (msg.sceneSound && typeof msg.sceneSound === "object") setSceneSound(msg.sceneSound as { sceneId: string | null; kept: Soundscape | null });
            if (msg.soundscape) {
              setSoundscape(msg.soundscape as Soundscape);
              void sound.setScape(msg.soundscape as Soundscape);
            }
            roleRef.current = you.role;
            setRole(you.role);
            setSelfId(you.id);
            setPlayers((msg.players as Seat[]) ?? []);
            setRoster(Array.isArray(msg.roster) ? (msg.roster as RosterEntry[]) : []);
            applyMap(msg.map as TableMap);
            if (msg.combat) setCombat(withClock(msg.combat as CombatView));
            if (msg.calendar) setCalendar(msg.calendar as CalendarView);
            if (msg.clocks) setClocks(msg.clocks as ClocksView);
            if (msg.theater) setTheater(msg.theater as TheaterState);
            setCombatVfx([]);
            // A new table: no read-aloud left over from the last.
            setReadAloudNow(null);
            if (msg.options) setOptions(msg.options as TableOptions);
            if (Array.isArray(msg.torches)) setTorches({ items: msg.torches as TorchTimerItem[], paused: Boolean((msg.options as TableOptions | undefined)?.paused), syncedAt: Date.now() });
            setChat((msg.chat as ChatLine[]) ?? []);
            if (msg.books) setBookShelf(msg.books as BookShelf);
            if (Array.isArray(msg.quickSlots)) setQuickSlotsState(msg.quickSlots as (QuickSlot | null)[]);
            if (msg.modifiers && typeof msg.modifiers === "object") setModifiers(msg.modifiers as ModifierStack);
            // This person's own settings (their colour and dice), kept by the GM's app.
            diceStore.connect((patch) => {
              const open = socketRef.current;
              if (open && open.readyState === WebSocket.OPEN) open.send(JSON.stringify({ type: "prefs", patch }));
            }, msg.prefs);
            if (msg.bookSounds && typeof msg.bookSounds === "object") setBookSounds(msg.bookSounds as Record<string, PageSounds>);
            setRecords(Object.fromEntries(((msg.records as TableRecord[]) ?? []).map((record) => [record.id, record])));
            setRemoteLabel(label);
            setPlayerScene(you.role === "player" && msg.scene ? toPlayerScene(msg.scene as NetScene, origin) : null);
            setConnected(true);
            setError(null);
            resolve();
            return;
          }
          if (msg.type === "players") setPlayers((msg.players as Seat[]) ?? []);
          if (msg.type === "roster" && Array.isArray(msg.roster)) setRoster(msg.roster as RosterEntry[]);
          // A plain list (the Players window asks again when someone leaves, as a new password takes that player off the
          // table) keeps the last "Done" note, so the GM still sees it; an error or another action replaces it.
          if (msg.type === "accounts")
            setAccounts((was) => ({ list: Array.isArray(msg.accounts) ? (msg.accounts as PlayerAccount[]) : [], note: typeof msg.done === "string" ? msg.done : typeof msg.error === "string" ? "" : was.note, error: typeof msg.error === "string" ? msg.error : "" }));
          if (msg.type === "map" || msg.type === "map-change") {
            const full = readMap(msg);
            if (!full) return;
            msg = full;
            const nextMap = msg as unknown as TableMap;
            const posSig = `${nextMap.sceneId ?? ""}|${(nextMap.tokens ?? []).map((t) => `${t.id}:${Math.round(t.x)},${Math.round(t.y)}`).join(";")}`;
            const sounds = Array.isArray(msg.sounds) ? (msg.sounds as { id: string; sound: string; gain: number; muffled?: boolean }[]) : [];
            // The GM's map view works out what the GM hears (from the selected token or the view's middle).
            const heardHere = !Array.isArray(msg.mapSounds);
            const seq = ++mapSeq;
            if (rolling.busy() && posSig === lastMapPosSig) {
              rolling.whenSettled(() => {
                if (generation.current !== gen || seq !== mapSeq) return;
                applyMap(nextMap);
                if (heardHere) sound.setPlaced(sounds);
              });
            } else {
              lastMapPosSig = posSig;
              applyMap(nextMap);
              if (heardHere) sound.setPlaced(sounds);
            }
          }
          // The GM's Preload for players: the next map's picture fetched now, into this browser's cache, at the
          // address the map will give when it is shown.
          if (msg.type === "preload" && typeof msg.url === "string" && msg.url.startsWith("/table/image?")) {
            void fetch(`${originRef.current}${msg.url}`, { cache: "force-cache" }).then((response) => response.blob()).catch(() => undefined);
          }
          if (msg.type === "library" && Array.isArray(msg.items)) setLibrary((current) => ({ ...current, [`${msg.module}|${msg.kind}`]: msg.items as LibraryItem[] }));
          if (msg.type === "dice-packs-updated") void dicePacks.refresh(false);
          if (msg.type === "krits" && msg.settings) setKrits(msg.settings as Record<string, string>);
          if (msg.type === "party" && msg.party) {
            const nextParty = msg.party as import("../party/PartySheet").PartyView;
            rolling.whenSettled(() => {
              if (generation.current !== gen) return;
              setParty(nextParty);
            });
          }
          if (msg.type === "combat" && msg.combat) {
            const nextCombat = withClock(msg.combat as CombatView);
            const seq = ++combatSeq;
            if (rolling.busy()) {
              // Apply structural changes (active turn, round, targets, roster) IMMEDIATELY so targeting &
              // turn order never feel stuck or target a stale creature, while deferring HP/wounds/health
              // updates until the active 3D roll stops so damage isn't spoiled mid-roll.
              setCombat((prev) => {
                if (!prev.entries.length) return nextCombat;
                const prevById = new Map(prev.entries.map((e) => [e.id, e]));
                return {
                  ...nextCombat,
                  entries: nextCombat.entries.map((entry) => {
                    const old = prevById.get(entry.id);
                    if (!old) return entry;
                    return { ...entry, hp: old.hp, wounds: old.wounds, temp: old.temp, health: old.health, bar: old.bar, deathsaves: old.deathsaves };
                  }),
                };
              });
              rolling.whenLastRollLanded(() => {
                if (generation.current !== gen || seq !== combatSeq) return;
                setCombat(nextCombat);
              });
            } else {
              setCombat(nextCombat);
            }
          }
          if (msg.type === "calendar" && msg.calendar) setCalendar(msg.calendar as CalendarView);
          if (msg.type === "clocks" && msg.clocks) setClocks(msg.clocks as ClocksView);
          if (msg.type === "theater" && msg.theater) setTheater(msg.theater as TheaterState);
          if (msg.type === "combat-vfx" && msg.vfx && typeof msg.vfx === "object") {
            const ev = msg.vfx as CombatVfxEvent;
            setCombatVfx((list) => [...list.slice(-30), ev]);
            window.setTimeout(() => setCombatVfx((list) => list.filter((item) => item.id !== ev.id)), 6000);
          }
          if (msg.type === "read-aloud" && typeof msg.text === "string") {
            const item = { text: msg.text, title: String(msg.title ?? ""), at: Date.now() };
            setReadAloudNow(item);
            setReadAloudLog((current) => [...current, item].slice(-30));
          }
          if (msg.type === "options" && msg.options) setOptions(msg.options as TableOptions);
          if (msg.type === "torches" && Array.isArray(msg.torches)) setTorches({ items: msg.torches as TorchTimerItem[], paused: Boolean(msg.paused), syncedAt: Date.now() });
          if (msg.type === "typing") {
            if (gmTypingTimer.current) window.clearTimeout(gmTypingTimer.current);
            setGmTyping(Boolean(msg.on));
            if (msg.on) gmTypingTimer.current = window.setTimeout(() => setGmTyping(false), 6000);
          }
          if (msg.type === "map-share") {
            setMapShared((count) => count + 1);
            setMapShareName(typeof msg.name === "string" ? msg.name : "");
          }
          if (msg.type === "bans" && Array.isArray(msg.bans)) setBans(msg.bans as Ban[]);
          if (msg.type === "bell") setBell({ id: ++bellCounter.current, from: String(msg.from ?? "GM") });
          if (msg.type === "hand" && typeof msg.name === "string") setHandRaised({ id: ++bellCounter.current, name: msg.name });
          if (msg.type === "view-pull") {
            const pull = { id: ++bellCounter.current, x: Number(msg.x), y: Number(msg.y), width: Number(msg.width), height: Number(msg.height), from: String(msg.from ?? "GM"), at: Date.now() };
            if ([pull.x, pull.y, pull.width, pull.height].every(Number.isFinite)) setViewPull(pull);
          }
          if (msg.type === "ruler") rulerStore.put(msg);
          if (msg.type === "explored") exploredStore.put(msg);
          if (msg.type === "float" && typeof msg.tokenId === "string" && Number(msg.amount)) {
            const tokenId = msg.tokenId;
            const amount = Number(msg.amount);
            rolling.whenSettled(() => {
              if (generation.current !== gen) return;
              const float = { id: ++pingCounter.current, tokenId, amount };
              setFloats((current) => [...current, float].slice(-24));
              window.setTimeout(() => setFloats((current) => current.filter((item) => item.id !== float.id)), 1800);
            });
          }
          if (msg.type === "ping") {
            const ping = { id: ++pingCounter.current, x: Number(msg.x), y: Number(msg.y), from: String(msg.from ?? ""), color: String(msg.color ?? "#fff") };
            setPings((current) => [...current, ping].slice(-12));
            window.setTimeout(() => setPings((current) => current.filter((item) => item.id !== ping.id)), 4200);
          }
          if (msg.type === "template-request" && msg.area && typeof msg.power === "string") {
            setTemplateAsk(msg as unknown as TemplateAsk);
            return;
          }
          if (msg.type === "notice" && typeof msg.text === "string") {
            const text = GM(msg.text);
            setNotice(text);
            window.setTimeout(() => setNotice((current) => (current === text ? null : current)), 2500);
          }
          if (msg.type === "card" && typeof msg.card === "string") {
            const card = msg.card;
            setChat((current) => current.map((line) => (line.roll?.card === card ? { ...line, roll: { ...line.roll, apply: msg.apply as DamageCard } } : line)));
          }
          if (msg.type === "prompt" && msg.prompt && typeof msg.prompt === "object") {
            const prompt = msg.prompt as ChatPrompt;
            setChat((current) => current.map((line) => (line.prompt?.id === prompt.id ? { ...line, prompt } : line)));
          }
          if (msg.type === "ready" && msg.ready && typeof msg.ready === "object") {
            const ready = msg.ready as ChatReady;
            setChat((current) => current.map((line) => (line.ready?.id === ready.id ? { ...line, ready } : line)));
          }
          if (msg.type === "vote" && typeof msg.id === "string") {
            const id = msg.id;
            setChat((current) => current.map((line) => (line.vote?.id === id ? { ...line, vote: { ...line.vote, yes: (msg.yes as string[]) ?? [], no: (msg.no as string[]) ?? [] } } : line)));
          }
          if (msg.type === "sound" && typeof msg.id === "string") void sound.play(msg.id, (msg.kind as "oneshots" | "sfx") ?? "sfx", Number(msg.volume ?? 1));
          if (msg.type === "sound-stop") {
            if (typeof msg.id === "string") sound.stop(msg.id);
            else sound.stopAll();
          }
          if (msg.type === "scene-sound") setSceneSound({ sceneId: typeof msg.sceneId === "string" ? msg.sceneId : null, kept: (msg.kept as Soundscape | null) ?? null });
          if (msg.type === "soundscape" && msg.soundscape) {
            setSoundscape(msg.soundscape as Soundscape);
            void sound.setScape(msg.soundscape as Soundscape);
          }
          if (msg.type === "sound-triggers" && Array.isArray(msg.triggers)) setSoundTriggers(msg.triggers as SoundTrigger[]);
          if (msg.type === "sound-triggers" && Array.isArray(msg.packTriggers)) setSoundPackTriggers(msg.packTriggers as SoundTrigger[]);
          if (msg.type === "kicked") {
            sentAway = GM(String(msg.reason ?? "The GM has asked you to leave the table."));
            setError(sentAway);
          }
          if (msg.type === "content-refreshed") {
            const at = Number(msg.at) || Date.now();
            sound.refresh(at);
            setContentAt(at);
          }
          if (msg.type === "books") setBookShelf({ active: (msg.active as string[]) ?? [], shared: (msg.shared as string[]) ?? [], images: (msg.images as ShownImage[]) ?? [] });
          if (msg.type === "image-shown" && typeof msg.id === "string") setImageShown({ id: msg.id, at: Date.now() });
          if (msg.type === "book-sounds" && msg.sounds && typeof msg.sounds === "object") setBookSounds(msg.sounds as Record<string, PageSounds>);
          if (msg.type === "book-contents-edited" && typeof msg.book === "string") setBookContentsStamps((current) => ({ ...current, [msg.book as string]: Date.now() }));
          if (msg.type === "book-page-edited" && typeof msg.book === "string" && typeof msg.page === "string") setBookPageStamps((current) => ({ ...current, [`${msg.book}|${msg.page}`]: Date.now() }));
          if (msg.type === "prefs") {
            diceStore.adopt(msg.prefs);
            accountUiChanged((msg.prefs as { ui?: unknown } | undefined)?.ui);
          }
          if (msg.type === "quickslots" && Array.isArray(msg.slots)) setQuickSlotsState(msg.slots as (QuickSlot | null)[]);
          if (msg.type === "modifiers" && msg.modifiers && typeof msg.modifiers === "object") setModifiers(msg.modifiers as ModifierStack);
          if (msg.type === "chat-cleared") {
            setChat([]);
            return;
          }
          if (msg.type === "shadow-roll" && Array.isArray(msg.sides)) {
            shadow.throw({ sides: msg.sides.map(Number).filter(Boolean), throw: msg.throw as DiceThrow | undefined });
            return;
          }
          if (msg.type === "chat") {
            const line = msg as unknown as ChatLine;
            const body = line.text ?? "";
            const isImmediateCombatNotice = /^\[(TURN|ROUND)\b/i.test(body) || /cannot reach|blocked by a wall/i.test(body);
            const isFollowupOutcome =
              !line.roll &&
              !isImmediateCombatNotice &&
              rolling.busy() &&
              (line.from === "Combat" ||
                line.id === "table" ||
                line.id === "combat" ||
                /^\[(ATTACK|DAMAGE|HEAL|SAVE|CHECK|CRITICAL|FUMBLE|KRAKEN|EFFECT|RESIST|TABLE|DEATH|MORALE|SCAR|TURN UNDEAD|RECHARGE|STABILIZE)/i.test(body));
            if (isFollowupOutcome) {
              // Wait for THIS roll to land (not future rolls on later turns) so combat lines stay in order.
              rolling.whenLastRollLanded(() => {
                if (generation.current !== gen) return;
                sound.lineArrived(line);
                setChat((current) => [...current, line].slice(-1000));
              });
            } else {
              // Its dice are thrown first; its card waits for them to land.
              rolling.arrived(line);
              // Its triggered sound plays as its result shows.
              sound.lineArrived(line);
              setChat((current) => [...current, line].slice(-1000));
              // Spoken (or emoted) as a character or creature, to the table: a bubble over its token.
              if (line.recordId && !line.roll && !line.to?.length && !line.secret && line.text.trim() && (!line.kind || ["say", "emote", "mood"].includes(line.kind))) {
                const bubble = { id: ++pingCounter.current, recordId: line.recordId, text: line.text.trim().slice(0, 240), kind: line.kind ?? "say" };
                setBubbles((current) => [...current.filter((item) => item.recordId !== bubble.recordId), bubble].slice(-12));
                // As long as it takes to read, or the person's own time (Settings: Speech bubble time).
                const seconds = Number(diceStore.settings().speechSeconds) || 0;
                window.setTimeout(() => setBubbles((current) => current.filter((item) => item.id !== bubble.id)), seconds ? seconds * 1000 : Math.min(10000, 3500 + bubble.text.length * 55));
              }
            }
          }
          // Every record this seat may see, again (the GM shared a book with the players, or stopped).
          if (msg.type === "records" && Array.isArray(msg.records)) setRecords(Object.fromEntries((msg.records as TableRecord[]).map((record) => [record.id, record])));
          if (msg.type === "record" && msg.record) {
            const record = msg.record as TableRecord;
            setRecords((current) => ({ ...current, [record.id]: record }));
          }
          if (msg.type === "record-gone" && typeof msg.id === "string") {
            const gone = msg.id;
            setRecords((current) => {
              const next = { ...current };
              delete next[gone];
              return next;
            });
          }
          if (msg.type === "op-result") requests.receive(msg);
          // Seated, a refusal is shown (Desktop's toast) and kept in the chat log as the seat's own line.
          if (msg.type === "error" && typeof msg.reason === "string") {
            const reason = GM(msg.reason);
            setError(reason);
            setChat((current) => [...current, { id: "local", from: "Table", text: reason, at: Date.now(), local: true }].slice(-1000));
          }
          if (msg.type === "scene" && roleRef.current === "player") {
            // No scene: the GM stopped sharing the map (or none is up): the player has no map.
            setPlayerScene(msg.scene ? toPlayerScene(msg.scene as NetScene, originRef.current) : null);
          }
        };

        socket.onclose = (event) => {
          if (!settled) {
            // Never opened: nothing answered there. Opened, then closed: the table turned us away.
            fail(
              opened
                ? "The table closed the connection before you were seated. Try again."
                : GM(`No table answered at ${label}. Check that the GM has pressed Play and that the address and port match. From another computer, the GM's firewall must allow Maelstrom VTT.`),
            );
            return;
          }
          // An attempt that timed out (never seated): its own promise has already said so.
          if (generation.current !== gen || intentional.current || !seated) return;
          // Sent away (kicked, banned, signed in elsewhere), or the GM closed the table (4003): back to the join screen, saying why.
          if (sentAway || event.code === 4003 || !lastJoin.current || !reconnectRef.current) {
            setError(sentAway || (event.code === 4003 ? GM("The GM closed the table.") : "The table closed."));
            reset();
            return;
          }
          // Dropped: the table stays on screen while we sit down again.
          requests.close("The connection dropped.");
          reconnectRef.current();
        };

        socket.onopen = () => {
          opened = true;
          socket.send(JSON.stringify({ type: "join", mapProtocol: 1, name: join.name, password: join.password, hostToken: join.hostToken, ...(join.account ? { account: join.account } : {}), ...(join.rejoin ? { rejoin: true } : {}) }));
        };
      });
    },
    [applyMap, reset],
  );

  // The connection dropped (not closed on purpose, not sent away): sit down again
  // with the same seat, after 1, 2, 4... seconds (at most 15), until it works, the
  // table says no, or the person leaves. A player signs in with their account's
  // token; the GM's window with its host token.
  reconnectRef.current = () => {
    const last = lastJoin.current;
    if (!last) return;
    window.clearTimeout(retryTimer.current);
    const attempt = (count: number) => {
      // The GM's own table on this computer not answering for a minute and a half has stopped: say so, not try forever.
      if (last.role === "dm" && count >= 8) {
        setError("Your table stopped answering. Press Play to host it again.");
        reset();
        void window.kraken?.stopHost().catch(() => undefined);
        return;
      }
      const delay = Math.min(15000, 1000 * 2 ** count);
      setReconnecting({ attempt: count + 1, at: Date.now() + delay });
      retryTimer.current = window.setTimeout(() => {
        const now = lastJoin.current;
        if (!now) return;
        const token = accountToken.current || savedSignIn(now.label)?.token || "";
        const join: JoinMessage = now.role === "player" && token ? { name: now.join.name, password: now.join.password, account: { token } } : { ...now.join, rejoin: true };
        connect(now.url, join, now.label, now.origin)
          .then(() => {
            setReconnecting(null);
            // The GM's window came back as someone else (another GM seat took the table): not ours any more.
            if (now.role === "dm" && roleRef.current !== "dm") {
              setError("Your table was taken over by another window.");
              intentional.current = true;
              socketRef.current?.close(4000);
              reset();
            }
          })
          .catch((caught: Error & { refused?: boolean }) => {
            if (!lastJoin.current) return;
            if (caught.refused) {
              setError(caught.message);
              reset();
              return;
            }
            attempt(count + 1);
          });
      }, delay);
    };
    attempt(0);
  };

  const leave = useCallback((force = false) => {
    if (!force && roleRef.current === "dm" && playersRef.current.some((seat) => seat.role === "player")) {
      void askConfirm("Close the table? Players will be disconnected.", { ok: "Close the table", danger: true }).then((ok) => {
 if (ok) void leave(true);
});
      return;
    }
    intentional.current = true;
    generation.current += 1;
    window.clearTimeout(retryTimer.current);
    const wasDm = roleRef.current === "dm";
    const socket = socketRef.current;
    socketRef.current = null;
    // 4000: left on purpose (the host frees the seat at once, keeping none for a reconnect).
    socket?.close(4000, "leave");
    setError(null);
    reset();
    if (wasDm) void window.kraken?.stopHost();
  }, [reset]);

  // A player signs this browser out of their account at this table and leaves:
  // the host forgets this browser's token; the password is needed next time.
  const signOut = useCallback(() => {
    const table = remoteLabel;
    const kept = table ? savedSignIn(table) : null;
    const socket = socketRef.current;
    if (kept && socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "sign-out", token: kept.token }));
    if (table) forgetSignIn(table);
    window.setTimeout(() => leave(true), 150);
  }, [remoteLabel, leave]);

  const host = useCallback(
    async (input: { name: string; port: number; password: string; lan: boolean; cloud: boolean; upnp?: boolean; listed?: boolean; campaignId: string }) => {
      setConnecting(true);
      setError(null);
      let started = false;
      try {
        if (!window.kraken) throw new Error("Hosting runs in the Maelstrom VTT app.");
        checkPort(input.port);
        if (!input.lan && !input.cloud) throw new Error("Turn on LAN or Internet.");
        const password = input.password.trim();
        const info = await window.kraken.startHost({
          port: input.port,
          password,
          lan: input.lan,
          cloud: input.cloud,
          upnp: Boolean(input.upnp),
          listed: Boolean(input.listed),
          gmName: input.name,
          campaignId: input.campaignId,
        });
        started = true;
        setHostInfo({
          port: info.port,
          addresses: info.addresses,
          v6: info.v6 ?? [],
          externalV4: info.externalV4 ?? "",
          externalV6: info.externalV6 ?? "",
          password,
          publicGame: password.length === 0,
          lan: input.lan,
          cloud: input.cloud,
          campaignId: input.campaignId,
          upnp: info.upnp ?? null,
          invite: info.invite ?? null,
          listed: info.listed ?? null,
        });
        await connect(
          endpoint("127.0.0.1", info.port, "ws"),
          { name: input.name, password, hostToken: info.hostToken },
          `127.0.0.1:${info.port}`,
          endpoint("127.0.0.1", info.port, "http"),
        );
        return null;
      } catch (caught) {
        if (started) await window.kraken?.stopHost().catch(() => undefined);
        setHostInfo(null);
        const message = plainError(caught, "Could not host.");
        setError(message);
        return message;
      } finally {
        setConnecting(false);
      }
    },
    [connect],
  );

  const join = useCallback(
    async (input: { name: string; address: string; port: number; password: string; accountPassword?: string }) => {
      setConnecting(true);
      setError(null);
      try {
        const relay = relayTarget(input.address);
        const address = cleanAddress(input.address);
        if (!relay) checkPort(input.port);
        if (!address) throw new Error("Enter the DM's address.");
        const tableKey = relay ? relay.httpOrigin : `${address}:${input.port}`;
        // This browser's sign-in at that table, when it is the same name.
        const kept = savedSignIn(tableKey);
        const token = kept && kept.name.toLowerCase() === input.name.trim().toLowerCase() ? kept.token : "";
        const account = input.accountPassword || token ? { ...(input.accountPassword ? { password: input.accountPassword } : {}), ...(token ? { token } : {}) } : undefined;
        const hostToken = !relay && (address === "127.0.0.1" || address === "localhost") ? new URLSearchParams(window.location.search).get("hostToken") || undefined : undefined;
        await connect(
          endpoint(address, input.port, "ws"),
          { name: input.name, password: input.password, ...(hostToken ? { hostToken } : {}), account },
          tableKey,
          endpoint(address, input.port, "http"),
        );
        return true;
      } catch (caught) {
        setError(plainError(caught, "Could not join."));
        return false;
      } finally {
        setConnecting(false);
      }
    },
    [connect],
  );

  // tag comes back on the roll in chat, so a caller can wait for its own roll.
  // tower: FG's dice tower, a roll only the GM sees.
  const roll = useCallback((formula: string, label = "", tag = "", tower = false, mode: RollMode = "public", as = "") => {
    const socket = socketRef.current;
    if (!formula.trim() || !socket || socket.readyState !== WebSocket.OPEN) return;
    // Sent on the table's connection as it is then (it may have come back while the dice were typed in).
    const send = (manual: number[] | null) =>
      socketRef.current?.readyState === WebSocket.OPEN &&
      socketRef.current.send(
        JSON.stringify({
          type: "roll",
          formula: formula.trim().slice(0, 200),
          label: label.slice(0, 120),
          ...(tag ? { tag } : {}),
          ...(tower ? { tower: true } : {}),
          ...(mode !== "public" ? { mode } : {}),
          ...(as ? { as } : {}),
          ...(manual?.length ? { manual } : {}),
          ...throwIntent(),
        }),
      );
    // FG's manual entry (this person's Settings): the faces their own dice show; cancelled, no roll. Not for the tower.
    if (!tower && canManualDice()) {
      void import("../dice/ManualDice").then(({ manualDice }) => manualDice.ask(formula.trim()).then((values) => values !== null && send(values)));
      return;
    }
    send(null);
  }, []);

  // The creation wizard's character: the host builds it and answers with its id.
  const buildCharacter = useCallback((spec: unknown, owner = "") => {
    return requests.id({ type: "build-character", spec, owner });
  }, []);

  // Traveller's character wizard (the GM's KrakenCharWizardMGT2, run on the host): start, call its steps, build.
  const lifeAction = useCallback((body: { action: "start" | "view" | "call" | "details" | "build" | "cancel"; name?: string; fn?: string; args?: unknown[]; build?: unknown }) => {
    return requests.request({ type: "mgt2-life", ...body }).then(reply => ({ id: String(reply.id ?? ""), life: reply.life ?? null }));
  }, []);

  // Starships (the 2d6 games): the GM makes one from a design; its sheet's edits (a player takes a station).
  const shipAction = useCallback((body: { action: "create"; name: string; design: string } | { action: "edit"; id: string; changes: { path: string; value: unknown }[] }) => {
    return requests.id({ type: "starship", ...body });
  }, []);

  // The GM's account controls: list, create (name, password), password (a new one), remove.
  const accountAction = useCallback((input: { action: "list" | "create" | "password" | "remove"; name?: string; password?: string }) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "accounts", ...input }));
  }, []);

  // FG's Character Selection: take a character no one holds; it becomes this seat's.
  // The GM's say over a character: give it to a player, release it (players may look it over and take it), or keep it.
  const characterOwner = useCallback((id: string, action: "give" | "release" | "keep", player = "") => {
    return requests.id({ type: "character-owner", id, action, player });
  }, []);
  const takeCharacter = useCallback((id: string) => {
    return requests.id({ type: "take-character", id });
  }, []);

  // A character file from another table (Kraken, FG, Foundry, Roll20): the host reads it.
  const importCharacter = useCallback((text: string, owner = "", source = "auto") => {
    return requests.id({ type: "character-import", text, owner, source });
  }, []);

  // Record changes go to the host, which answers with the record's id or why not.
  const op = useCallback(
    (message: { op: "create"; input: RecordInput; blank?: boolean } | { op: "update"; id: string; patch: RecordPatch; replace?: boolean } | { op: "delete"; id: string }) => {
      return requests.id({ type: "op", ...message });
    },
    [],
  );
  // The campaign's content (electron/content.cjs): copies, story, tables, identifying, encounters,
  // parcels, quests; the host answers with what it made or did, or why not.
  const content = useCallback(<T = unknown,>(type: ContentRequest, body: Record<string, unknown>) => {
    return requests.request({ ...body, type }).then(reply => reply.result as T);
  }, []);

  // The walk a dragged token would take there (the host's: a player is never sent the walls): square centres round
  // the walls, or the straight line.
  const tokenRoute = useCallback((id: string, x: number, y: number) => {
    return requests.request({ type: "token-route", id, x, y }).then(reply => reply.result as { points: { x: number; y: number }[]; routed: boolean; blocked?: boolean });
  }, []);

  // A SIEGE check for a character; the host rolls it and posts the result.
  const siegeCheck = useCallback((id: string, attribute: string, cl = 0, save = false, extra?: { label?: string; bonus?: number; addLevel?: boolean; kind?: string; skill?: string; dc?: number; advantage?: string }) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    const intent = throwIntent();
    withManual(extra?.kind ?? (save ? "save" : "check"), extra?.advantage, (manual) => socketRef.current?.readyState === WebSocket.OPEN && socketRef.current.send(JSON.stringify({ type: "siege-check", id, attribute, cl, ...(save ? { label: `${attribute[0].toUpperCase()}${attribute.slice(1)} save` } : {}), ...(extra ?? {}), ...(manual ? { manual } : {}), ...intent })));
  }, []);

  // Dual class or reclass at a level up (the Adventurer's Backpack).
  const changeClass = useCallback((id: string, mode: "dual" | "reclass", className: string) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "class-change", id, mode, className }));
  }, []);

  // Ironsworn and Starforged: a character's moves, tracks and assets (id), or the oracles, Delve's sites and the
  // tracker's foes (no id). The host does it (electron/ironsworn.cjs) and answers with what happened.
  const ironsworn = useCallback((action: string, id = "", args: Record<string, unknown> = {}) => {
    return requests.action({ type: "ironsworn", id, action, args, ...throwIntent() });
  }, []);
  // Bookkeeping (electron/bookkeeping.cjs): a character's ammunition picked up, an item used (on whom),
  // a ration eaten, skins filled, a pack opened, an item put in a container; answered with what happened.
  const bookkeeping = useCallback((id: string, action: string, args: Record<string, unknown> = {}) => {
    return requests.action({ type: "bookkeeping", id, action, args, ...throwIntent() });
  }, []);
  // A rest by the game's rules: a character's (id), or the GM's whole party (id null).
  const rest = useCallback((id: string | null, kind: "short" | "long", args: { hitDice?: number } = {}) => {
    return requests.action({ type: "rest", ...(id ? { id } : {}), args: { kind, ...(id ? {} : { party: true }), ...args }, ...throwIntent() });
  }, []);
  useEffect(() => setItemUser((recordId, item, to) => void bookkeeping(recordId, "use", { item, to }).catch(() => undefined)), [bookkeeping]);
  // Cairn: rest, Fatigue, spells, Scars, Growth (the host does it: electron/cairn.cjs).
  const cairnAction = useCallback((id: string, action: string, args: Record<string, unknown> = {}) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    socket.send(JSON.stringify({ type: "cairn", id, action, args, ...throwIntent() }));
    return Promise.resolve();
  }, []);
  // Fate: a character's rolls, invokes, fate points, stress, consequences and
  // milestones (id), or the table's own (no id: the scene's aspects, the GM's pool).
  const fateAction = useCallback((id: string | null, action: string, args: Record<string, unknown> = {}) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    socket.send(JSON.stringify({ type: "fate", ...(id ? { id } : {}), action, args, ...throwIntent() }));
    return Promise.resolve();
  }, []);
  // Apeira Astra: experience spent on a skill's next level or a characteristic +1 (the host checks the cost).
  const improveCharacter = useCallback((id: string, what: { skill?: string; attribute?: string }) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    socket.send(JSON.stringify({ type: "character-improve", id, ...what }));
    return Promise.resolve();
  }, []);
  // Apeira Astra: Marks and tricks (award / take: the GM's; learn: the player's, a trick with an unspent Mark; forget: the GM's correction).
  const markCharacter = useCallback((id: string, action: "award" | "learn" | "forget" | "take", trick = "") => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error("Not connected."));
    socket.send(JSON.stringify({ type: "character-mark", id, action, ...(trick ? { trick } : {}) }));
    return Promise.resolve();
  }, []);
  // choices (5E, the level up dialog): hit points rolled or fixed, a subclass, an Ability Score Improvement or a feat.
  const levelUp = useCallback((id: string, packageKey?: string, choices?: { hp?: "roll" | "average"; subclass?: string; asi?: Record<string, number>; feat?: string; expertise?: string[]; spells?: string[] }) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "level-up", id, ...(packageKey ? { package: packageKey } : {}), ...(choices ? { choices } : {}) }));
  }, []);

  const sendChat = useCallback((text: string, how: ChatSend = {}) => {
    const socket = socketRef.current;
    const line = text.trim();
    if ((!line && !how.link) || !socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "chat", text: line.slice(0, 500), ...how }));
  }, []);
  // The table's own commands (FG's): the GM's /kick and /save, anyone's /vote.
  const tableCommand = useCallback((body: Record<string, unknown>) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(body));
  }, []);
  // A line on this screen only (/help, /info), and /clear.
  const clearError = useCallback(() => setError(null), []);
  const note = useCallback((text: string, from = "Maelstrom") => setChat((current) => [...current, { id: "local", from, text, at: Date.now(), local: true }].slice(-1000)), []);
  // Sound, the GM's: the library, playing for the table, ambience, music, the chat's triggers.
  const soundList = useCallback(async (refresh = false): Promise<SoundLibrary> => {
    if (refresh) sound.refresh(Date.now());
    const response = await fetch(`${originRef.current}/sound/list?token=${assetRef.current}${refresh ? "&refresh=1" : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error("No sounds.");
    const library = (await response.json()) as SoundLibrary;
    if (library.triggers) setSoundTriggers(library.triggers);
    if (library.packTriggers) setSoundPackTriggers(library.packTriggers);
    return library;
  }, []);
  const soundCommand = useCallback((body: Record<string, unknown>) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(body));
  }, []);

  // The GM's art library (portraits and tokens), served by the host to this seat.
  const artUrl = useCallback((id: string) => (id && assetRef.current ? `${originRef.current}/art/file?token=${assetRef.current}&id=${encodeURIComponent(id)}` : ""), []);
  // A creature's picture from its module (NPCs), served by the host.
  const recordArtUrl = useCallback(
    (recordId: string, kind: "token" | "portrait" | "card" = "token", row = "") =>
      assetRef.current ? `${originRef.current}/table/record-art?token=${assetRef.current}&record=${encodeURIComponent(recordId)}&kind=${kind}${row ? `&row=${encodeURIComponent(row)}` : ""}` : "",
    [],
  );
  // A picture of the GM's FG character wizard (its extension's graphics folder, served by the host).
  const wizardArtUrl = useCallback(
    (extension: string, file: string, ink = false) => (assetRef.current ? `${originRef.current}/wizard-art?token=${assetRef.current}&ext=${encodeURIComponent(extension)}&file=${encodeURIComponent(file)}${ink ? "&ink=1" : ""}` : ""),
    [],
  );
  // A call of the GM's FG character wizard's own script (its race, class and alignment words): values, and pictures for icon names.
  const wizardText = useCallback(async (extension: string, fn: string, args: unknown[] = []): Promise<{ values: (string | null)[]; files: (string | null)[] }> => {
    if (!assetRef.current) return { values: [], files: [] };
    const response = await fetch(`${originRef.current}/wizard-text?token=${assetRef.current}&ext=${encodeURIComponent(extension)}&fn=${encodeURIComponent(fn)}&args=${encodeURIComponent(JSON.stringify(args))}`);
    if (!response.ok) return { values: [], files: [] };
    const body = (await response.json()) as { values?: (string | null)[]; files?: (string | null)[] };
    return { values: body.values ?? [], files: body.files ?? [] };
  }, []);
  // Background decals and wallpapers: a picture (any seat), and the list to choose from (the GM's).
  const decalUrl = useCallback(
    (id: string, kind: PictureKind = "decal") => (id && assetRef.current ? `${originRef.current}/${kind}/file?token=${assetRef.current}&id=${encodeURIComponent(id)}` : ""),
    [],
  );
  // Books: a route of the host's (the list, a book's contents, a page), and pictures.
  const bookFetch = useCallback(async <T,>(route: "list" | "contents" | "page" | "record" | "search" | "find" | "link", params: Record<string, string> = {}): Promise<T> => {
    const query = new URLSearchParams({ token: assetRef.current, ...params });
    const response = await fetch(`${originRef.current}/book/${route}?${query}`);
    if (!response.ok) throw new Error(route === "list" ? "No books here." : "That book is not open to you.");
    return (await response.json()) as T;
  }, []);
  // One of the campaign's own maps (the GM's): as a map bundle (its one master), and its picture.
  const ownMap = useCallback(async (file: string) => {
    const response = await fetch(`${originRef.current}/table/own-map?token=${assetRef.current}&file=${encodeURIComponent(file)}`);
    if (!response.ok) throw new Error(response.status === 404 ? "That map's picture is no longer in the campaign's Maps folder." : GM("Only the GM opens the campaign's own maps."));
    return new Uint8Array(await response.arrayBuffer());
  }, []);
  const ownPictureUrl = useCallback((file: string) => (assetRef.current ? `${originRef.current}/table/own-picture?token=${assetRef.current}&file=${encodeURIComponent(file)}` : ""), []);
  const bookUrl = useCallback(
    (route: "cover" | "picture" | "media", book: string, file = "") =>
      // "@own": one of the campaign's own pictures (a handout the GM added to Images).
      route === "picture" && book === "@own" && assetRef.current
        ? `${originRef.current}/table/own-picture?token=${assetRef.current}&file=${encodeURIComponent(file)}`
        : assetRef.current ? `${originRef.current}/book/${route}?${new URLSearchParams({ token: assetRef.current, book, ...(file ? { file } : {}) })}` : "",
    [],
  );
  const decalList = useCallback(async (kind: PictureKind = "decal", refresh = false): Promise<DecalItem[]> => {
    const response = await fetch(`${originRef.current}/${kind}/list?token=${assetRef.current}${refresh ? "&refresh=1" : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error("Nothing to choose from.");
    return (await response.json()) as DecalItem[];
  }, []);
  const artList = useCallback(async (kind: "portrait" | "token", refresh = false) => {
    const response = await fetch(`${originRef.current}/art/list?token=${assetRef.current}&kind=${kind}${refresh ? "&refresh=1" : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error("No art library.");
    return (await response.json()) as import("../characters/ArtPicker").ArtItem[];
  }, []);
  // A portrait or token from this computer: kept by the host with the campaign, for everyone at the table. Its art id.
  const uploadArt = useCallback(async (kind: "portrait" | "token", file: File) => {
    const response = await fetch(`${originRef.current}/art/upload?${new URLSearchParams({ token: assetRef.current ?? "", kind, name: file.name })}`, { method: "POST", body: file });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!response.ok || !body.id) throw new Error(body.error || "That picture could not be added.");
    return body.id;
  }, []);

  const send = useCallback((message: Record<string, unknown>) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }, []);
  // As FG's /clear, and it stays cleared: the host remembers when this seat cleared.
  const clearChat = useCallback(() => {
    setChat([]);
    send({ type: "chat-clear" });
  }, [send]);

  // Map actions. The host decides (walls, ownership) and sends everyone their view.
  const placeToken = useCallback((recordId: string | null, x?: number, y?: number, name?: string) => {
    send({ type: "token-place", recordId, x, y, name });
  }, [send]);
  const moveToken = useCallback((id: string, x: number, y: number, snap = true, via?: { x: number; y: number }[]) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    setMap((current) => ({ ...current, tokens: current.tokens.map((token) => (token.id === id ? { ...token, x, y } : token)) }));
    send({ type: "token-move", id, x, y, snap, ...(via?.length ? { via } : {}) });
  }, [send]);
  // A group dragged together: each token to its own place, in one message.
  const moveTokens = useCallback((moves: { id: string; x: number; y: number }[], snap = true) => {
    const at = new Map(moves.map((move) => [move.id, move]));
    setMap((current) => ({ ...current, tokens: current.tokens.map((token) => (at.has(token.id) ? { ...token, x: at.get(token.id)!.x, y: at.get(token.id)!.y } : token)) }));
    send({ type: "token-move", moves, snap });
  }, [send]);
  const removeToken = useCallback((id: string) => send({ type: "token-remove", id }), [send]);
  const updateToken = useCallback(
    (id: string, patch: Partial<Pick<MapToken, "name" | "hidden" | "squares" | "faction" | "owner" | "vision" | "facing" | "unidentified" | "senses" | "elevation">> & { light?: string | MapToken["light"] }) => send({ type: "token-update", id, patch }),
    [send],
  );
  const updateSettings = useCallback((patch: import("../table/SceneSettings").SceneSettingsPatch) => send({ type: "scene-settings", patch }), [send]);
  // fade: FG's pointer, gone after a few seconds.
  const draw = useCallback((points: number[], color: string | null, width: number, shape?: string, fade?: boolean) => send({ type: "draw", points, ...(color ? { color } : {}), width, ...(shape && shape !== "free" ? { shape } : {}), ...(fade ? { fade: true } : {}) }), [send]);
  // A shape's two points moved (its handles dragged): the drawer's own, or the GM's any.
  const updateDrawing = useCallback((id: string, points: number[]) => send({ type: "draw-update", id, points }), [send]);
  const eraseDrawing = useCallback((id: string) => send({ type: "draw-erase", id }), [send]);
  // The calendar: the GM sets or moves the date; anyone writes notes on a day (calendar.cjs).
  // The GM reads boxed text aloud: to chat, and over the map as a bubble for everyone.
  const sendReadAloud = useCallback((text: string, title?: string) => send({ type: "read-aloud", text, title }), [send]);
  const dismissReadAloud = useCallback(() => setReadAloudNow(null), []);
  const calendarOp = useCallback((message: Record<string, unknown>) => send({ type: "calendar", ...message }), [send]);
  // The clocks: the GM adds, ticks, changes, removes them; and sets the Score panel (clocks.cjs).
  const clocksOp = useCallback((message: Record<string, unknown>) => send({ type: "clocks", ...message }), [send]);
  // Forged in the Dark: a scoundrel's roll or sheet action (id), or the crew's and the Score panel's (id ""): electron/forged.cjs.
  const forgedAction = useCallback((id: string, action: string, args: Record<string, unknown> = {}) => send({ type: "forged", ...(id ? { id } : {}), action, args, ...throwIntent() }), [send]);
  const clearDrawings = useCallback(() => send({ type: "draw-clear" }), [send]);
  // Death markers: the GM removes one (right-click) or clears them all.
  // The Players window's controls (the GM's), a player's own presence, the GM's pause and view pull.
  const kickPlayer = useCallback((name: string, ban = false) => send({ type: "kick", name, ...(ban ? { ban: true } : {}) }), [send]);
  const unbanPlayer = useCallback((name: string) => send({ type: "bans", action: "unban", name }), [send]);
  const ringPlayer = useCallback((name: string) => send({ type: "ring", name }), [send]);
  // A player's own (afk, idle, hand), or with name the GM's for that player.
  const setPresence = useCallback((change: { afk?: boolean; idle?: boolean; hand?: boolean }, name?: string) => send({ type: "presence", ...change, ...(name ? { name } : {}) }), [send]);
  const pullView = useCallback((view: { x: number; y: number; width: number; height: number }) => send({ type: "view-pull", ...view }), [send]);
  const viewAs = useCallback((name: string) => send({ type: "playtest", preview: Boolean(name), as: name }), [send]);
  const setPaused = useCallback((paused: boolean) => send({ type: "table-options", options: { paused } }), [send]);
  const removeDeathMarker = useCallback((id: string) => send({ type: "death-marker", action: "remove", id }), [send]);
  const clearDeathMarkers = useCallback(() => send({ type: "death-marker", action: "clear" }), [send]);
  // The GM's map editor: walls and undo.
  const wall = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "wall", action, ...payload }), [send]);
  const mapUndo = useCallback(() => send({ type: "map-undo" }), [send]);
  // The GM's image window: closed, or a play test (a test token, the players' view) on or off.
  const prepClose = useCallback(() => send({ type: "prep-close" }), [send]);
  const playtest = useCallback((on: boolean, at?: { x: number; y: number }) => send({ type: "playtest", on, ...(at ? { at } : {}) }), [send]);
  // The player vision preview (the players' view of the GM's map, or a single token's eyes), and the table map shared or not.
  const visionPreview = useCallback((on: boolean, tokenId?: string) => send({ type: "playtest", preview: on, ...(tokenId !== undefined ? { tokenId } : {}) }), [send]);
  const shareTableMap = useCallback((on: boolean) => send(on ? { type: "map-share" } : { type: "scene-share", on: false }), [send]);
  const mask = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "mask", action, ...payload }), [send]);
  const libraryAction = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "library", action, ...payload }), [send]);
  // The GM's: an FG module's maps as a bundle to open on the table.
  const fgMaps = useCallback(async (module: string, only = "", file = "") => {
    const response = await fetch(`${originRef.current}/table/fg-maps?token=${assetRef.current}&module=${encodeURIComponent(module)}${only ? `&only=${encodeURIComponent(only)}` : ""}${file ? `&file=${encodeURIComponent(file)}` : ""}`);
    if (!response.ok) throw new Error(await response.text());
    return new Uint8Array(await response.arrayBuffer());
  }, []);
  const paint = useCallback((payload: Record<string, unknown>) => send({ type: "draw", ...payload }), [send]);
  const fx = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "fx", action, ...payload }), [send]);
  const tile = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "tile", action, ...payload }), [send]);
  const label = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "label", action, ...payload }), [send]);
  const mapGroup = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "map-group", action, ...payload }), [send]);
  const placeLight = useCallback((light: Partial<SceneLightRecord> & { preset?: string }) => send({ type: "light-place", light }), [send]);
  const updateLight = useCallback((id: string, patch: Partial<SceneLightRecord>) => send({ type: "light-update", id, patch }), [send]);
  const removeLight = useCallback((id: string) => send({ type: "light-remove", id }), [send]);
  // The party sheet's GM actions; the host splits and posts them as FG does.
  // The combat tracker: every action goes to the host, which applies FG's rules.
  // The tracker's rolls are thrown from where they were asked for.
  // A cast from this screen may be asked to place its area's template first (place: the
  // map can); a power's own action key travels as castAction (a sheet's per-action Cast
  // buttons name it `action`, which would replace the tracker action itself).
  const ct = useCallback(
    (action: string, payload: Record<string, unknown> = {}) => {
      if (action === "cast") {
        const { action: castAction, ...rest } = payload;
        return send({ type: "ct", place: true, ...rest, action, ...(castAction ? { castAction } : {}), ...throwIntent() });
      }
      // A roll of the creature's own die (an attack, a save, a death save): manual dice asked first.
      if (["attack", "save", "death-save"].includes(action) && manualFor(action)) {
        const intent = throwIntent();
        withManual(action, payload.advantage, (manual) => send({ type: "ct", action, ...payload, ...(manual ? { manual } : {}), ...intent }));
        return true;
      }
      return send({ type: "ct", action, ...payload, ...throwIntent() });
    },
    [send],
  );
  const setTableOptions = useCallback((patch: Partial<TableOptions>) => send({ type: "table-options", options: patch }), [send]);
  const torchAction = useCallback((action: "relight" | "snuff", tokenId: string) => send({ type: "torch-action", action, tokenId }), [send]);
  // member: that character alone (FG's XP dropped on a PC); none: the party, split. reason: optional 1-2 sentence GM note.
  const partyAwardXP = useCallback((xp: number, member?: string, reason?: string) => send({ type: "party-award-xp", xp, ...(member ? { member } : {}), ...(reason?.trim() ? { reason: reason.trim() } : {}) }), [send]);
  // FG's Party Attack: a d20 + bonus at each member's AC.
  const partyAttack = useCallback((bonus: number, secret = false) => send({ type: "party-attack", bonus, ...(secret ? { secret: true } : {}) }), [send]);
  const partyAward = useCallback((kind: "quests" | "encounters" | "awards" | "all", id?: string) => send({ type: "party-award", kind, id }), [send]);
  const partyAddAward = useCallback((spec: { reason: string; xp: number; member?: string; awardNow?: boolean }) => send({ type: "party-add-award", reason: spec.reason, xp: spec.xp, ...(spec.member ? { member: spec.member } : {}), ...(spec.awardNow ? { awardNow: true } : {}) }), [send]);
  const partyDistribute = useCallback(() => send({ type: "party-distribute" }), [send]);
  // FG's Sell (unassigned parcel items at a percent of their cost) and Identified / Identify All (no id).
  const partySell = useCallback((percent: number) => send({ type: "party-sell", percent }), [send]);
  const partyIdentify = useCallback((id: string, on = true) => send({ type: "party-identify", id, on }), [send]);
  const partyGroup = useCallback((kind: "check" | "save", attribute: string, cl: number) => send({ type: "party-group", kind, attribute, cl }), [send]);
  // The party sheet's group roll for every game: a check, save or skill; rolled now, or asked of the players.
  const partyRoll = useCallback((spec: { kind: "check" | "save" | "skill"; attribute?: string; skill?: string; dc?: number; mode: "roll" | "ask"; members?: string[] }) => send({ type: "party-group", ...spec }), [send]);
  // as: who opens it (the character spoken as in chat), for the host's line "<as> opens the door".
  const setDoor = useCallback((id: string, state?: number) => send({ type: "door", id, state, as: speakingAs.get() || undefined }), [send]);
  const setDoorKind = useCallback((id: string, kind: string) => send({ type: "door-kind", id, kind }), [send]);
  const setDoorSounds = useCallback((id: string, sounds: { open?: string; close?: string }) => send({ type: "door-sounds", id, ...sounds }), [send]);
  const setSight = useCallback((on: boolean) => send({ type: "sight", on }), [send]);
  const setLocked = useCallback((on: boolean) => send({ type: "lock", on }), [send]);
  const ping = useCallback((x: number, y: number) => send({ type: "ping", x, y }), [send]);
  // This seat's ruler as it is drawn (none: let go), for the other seats on the map.
  const ruler = useCallback((points: number[]) => send({ type: "ruler", points }), [send]);
  // The GM: forget what a player (or everyone: "") has explored of this scene.
  const resetExplored = useCallback((player: string) => send({ type: "explored-reset", player }), [send]);
  // Undo a token's last move (Ctrl+Z); the GM's yes or no to moves asked for while movement is locked.
  const undoMove = useCallback((id: string) => send({ type: "token-undo", id }), [send]);
  // The GM's sounds placed on the map (add, update, remove).
  const mapSound = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "map-sound", action, ...payload }), [send]);
  // A trap: its rolls, applied, let go (tokenId), shown to the players or hidden (region, on); a secret door found.
  const trap = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "trap", action, ...payload }), [send]);
  // Tabletop Map Editor Regions tab (add, update, remove).
  const region = useCallback((action: string, payload: Record<string, unknown> = {}) => send({ type: "map-region", action, ...payload }), [send]);
  const doorFound = useCallback((id: string, on: boolean) => send({ type: "door-found", id, on }), [send]);
  const approveMoves = useCallback((ids: string[] | "all", accept: boolean) => send({ type: "move-approve", ...(ids === "all" ? { all: true } : { ids }), accept }), [send]);
  // The GM: the map opens on every player's screen.
  // to: only these players (FG's share with chosen players); none: everyone.
  // The GM's entry has words in it (on) or not: told to the players at most every few seconds.
  const typingSent = useRef(0);
  const sendTyping = useCallback(
    (on: boolean) => {
      const now = Date.now();
      if (on && now - typingSent.current < 3000) return;
      typingSent.current = on ? now : 0;
      send({ type: "typing", on });
    },
    [send],
  );
  const shareMap = useCallback((to?: string[]) => send({ type: "map-share", ...(to?.length ? { to } : {}) }), [send]);

  useEffect(() => {
    window.__kraken = {
      publish,
      sendChat,
      moveToken,
      placeToken,
      setDoor,
      roll,
      op,
      snapshot: () => ({
        role: stateRef.current.role,
        selfId: stateRef.current.selfId,
        players: stateRef.current.players,
        map: stateRef.current.map,
        chat: stateRef.current.chat,
        sceneName: stateRef.current.playerScene?.name ?? null,
        records: Object.values(stateRef.current.records),
      }),
    };
    return () => {
      delete window.__kraken;
    };
  }, [publish, sendChat, moveToken, placeToken, setDoor, roll, op]);

  const clearTemplateAsk = useCallback(() => setTemplateAsk(null), []);
  return {
    options,
    setTableOptions,
    torches,
    torchAction,
    connected,
    connecting,
    reconnecting,
    bans,
    bell,
    handRaised,
    viewPull,
    mapShareName,
    gmTyping,
    sendTyping,
    kickPlayer,
    unbanPlayer,
    ringPlayer,
    setPresence,
    pullView,
    viewAs,
    setPaused,
    canHost: typeof window !== "undefined" && Boolean(window.kraken),
    role,
    selfId,
    hostInfo,
    remoteLabel,
    players,
    roster,
    accounts,
    accountAction,
    map,
    party,
    krits,
    library,
    libraryAction,
    fgMaps,
    ownMap,
    ownPictureUrl,
    combat,
    calendar,
    calendarOp,
    clocks,
    clocksOp,
    theater,
    theaterCommand: (payload: Record<string, unknown>) => send({ type: "theater", ...payload }),
    combatVfx,
    sendCombatVfxTest: (vfx: Partial<CombatVfxEvent>) => send({ type: "combat-vfx-test", vfx }),
    forgedAction,
    readAloudNow,
    readAloudLog,
    sendReadAloud,
    dismissReadAloud,
    pings,
    floats,
    bubbles,
    ruler,
    resetExplored,
    undoMove,
    tokenRoute,
    approveMoves,
    trap,
    doorFound,
    mapSound,
    mapShared,
    notice,
    // An area spell waiting for its template (the map places it, or Escape cancels).
    templateAsk,
    clearTemplateAsk,
    chat,
    records,
    error,
    clearError,
    contentAt,
    playerScene,
    host,
    join,
    leave,
    signOut,
    publish,
    sendChat,
    placeToken,
    moveToken,
    moveTokens,
    removeToken,
    updateToken,
    setDoor,
    setDoorKind,
    setDoorSounds,
    setSight,
    setLocked,
    ping,
    shareMap,
    updateSettings,
    placeLight,
    draw,
    updateDrawing,
    eraseDrawing,
    clearDrawings,
    removeDeathMarker,
    clearDeathMarkers,
    updateLight,
    removeLight,
    ct,
    // Area templates by hand (the map toolbar's Area template tool): place, move, remove, clear.
    template: (action: string, payload: Record<string, unknown> = {}) => send({ type: "template", action, ...payload }),
    // The Effects list: apply, remove, update, snuff, relight; the GM's own: save, delete (electron/effects.cjs).
    effects: (action: string, payload: Record<string, unknown> = {}) => send({ type: "effects", action, ...payload }),
    partyAwardXP,
    partyAward,
    partyAddAward,
    partyDistribute,
    partySell,
    partyAttack,
    partyIdentify,
    partyGroup,
    partyRoll,
    artUrl,
    artList,
    uploadArt,
    tableCommand,
    soundscape,
    sceneSound,
    ruleset,
    soundTriggers,
    soundPackTriggers,
    bookShelf,
    imageShown,
    bookSounds,
    // The GM's: a sound on one of a page's sound links, or in its story.
    bookPageStamps,
    bookContentsStamps,
    // The GM's change to a book's contents (set: its chapters, sections and pages; revert: the book's own).
    editBookContents: (change: { book: string; action: "set" | "revert"; chapters?: BookContents["chapters"] }) => {
      return requests.done({ type: "book-contents", ...change });
    },
    // The GM's change to a book page (set: its name and blocks; revert: the book's own page again).
    editBookPage: (change: { book: string; page: string; action: "set" | "revert"; name?: string; blocks?: BookBlock[] }) => {
      return requests.done({ type: "book-page", ...change });
    },
    setBookSound: (change: { book: string; page: string; action: "bind" | "unbind" | "add" | "remove"; key?: string; block?: number; id?: string; sound?: string; kind?: string; label?: string }) => send({ type: "book-sound", ...change }),
    // The modifier box beside the tray (the host keeps it, every roll this seat starts reads it).
    modifiers,
    modify: (change: { action: "add" | "remove" | "set" | "clear" | "key" | "mode"; value?: number; label?: string; index?: number; key?: string; on?: boolean; mode?: RollMode }) => send({ type: "modifiers", ...change }),
    quickSlots,
    setQuickSlots: (slots: (QuickSlot | null)[]) => {
      setQuickSlotsState(slots);
      send({ type: "quickslots", slots });
    },
    bookFetch,
    bookUrl,
    // The GM's: share a book with the players (or stop), show them a picture, take it back.
    // The character sheet: fields typed on it (the host works the numbers out again).
    importCharacter,
    takeCharacter,
    characterOwner,
    editCharacter: (id: string, changes: { path: string; value: unknown }[]) => send({ type: "character-edit", id, changes }),
    // A record dropped on the sheet (FG's sheet drop): a race or class, a spell, an item.
    dropOnCharacter: (id: string, recordId: string) => send({ type: "character-drop", id, recordId }),
    activateBook: (book: string, active: boolean) => send({ type: "book-activate", book, active }),
    // The party's watch order and formation (a player moves their own characters).
    partyOrder: (change: { action: "place" | "remove" | "watch" | "fill" | "rotate" | "clear"; id?: string; x?: number; y?: number; watch?: number; columns?: number; direction?: "left" | "right" }) => send({ type: "party-order", ...change }),
    shareBook: (book: string, shared: boolean) => send({ type: "book-share", book, shared }),
    // The party's stash: put a row of a character's gear in (put: character, key), or take an item out (take: id, character).
    partyStash: (change: { action: "put"; character: string; key: string } | { action: "take"; id: string; character: string }) => send({ type: "party-stash", ...change }),
    showImage: (book: string, file: string, name: string, to?: string[]) => send({ type: "image-share", book, file, name, ...(to?.length ? { to } : {}) }),
    hideImage: (id: string) => send({ type: "image-unshare", id }),
    soundList,
    soundCommand,
    note,
    clearChat,
    decalUrl,
    decalList,
    recordArtUrl,
    wizardArtUrl,
    wizardText,
    roll,
    op,
    content,
    siegeCheck,
    buildCharacter,
    shipAction,
    lifeAction,
    levelUp,
    improveCharacter,
    markCharacter,
    cairnAction,
    bookkeeping,
    rest,
    fateAction,
    ironsworn,
    wall,
    mapUndo,
    prepClose,
    playtest,
    visionPreview,
    shareTableMap,
    mask,
    label,
    mapGroup,
    paint,
    fx,
    tile,
    region,
    changeClass,
  };
}

export type Session = ReturnType<typeof useSession>;
