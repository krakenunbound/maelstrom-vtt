import { createPlayUpdates } from "./playUpdates";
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
import { GM } from "../ui/gmTitle";
import { createSessionRequests } from "./requests";
import { createItemUses, itemKey } from "./itemUses";
import { useScenePublisher } from "./useScenePublisher";
import { EMPTY_THEATER, type TheaterState } from "../theater/theaterData";
import type { CombatVfxEvent } from "../table/combatVfxPrefs";
import { type ViewPull, type TemplateAsk, type TableMap, type LibraryItem, type Ping, type Float, type Bubble, EMPTY_MAP, type NetScene, toPlayerScene } from "./mapState";
import type { ModifierStack, DamageCard, ChatReady, ChatLine, ChatPrompt, ReadAloud, RollMode, ChatSend, QuickSlot } from "./chatTypes";
import type { ShownImage, BookShelf, PageSounds } from "./bookTypes";
import { type HostInfo, type JoinMessage, savedSignIn, forgetSignIn, keepSignIn, relayTarget, endpoint, cleanAddress, checkPort, plainError } from "./connection";
import { type Seat, type RosterEntry, type PlayerAccount, type CalendarView, type ClocksView, type TorchesState, type TableOptions, type SoundTrigger, type Ban, type TorchTimerItem } from "./tableTypes";
import { type CombatView, withClock } from "./combatState";
import { type TableRecord } from "./recordTypes";
import { useRecordOperations } from "./useRecordOperations";
import { useSessionAssets } from "./useSessionAssets";
import { useMapActions } from "./useMapActions";
import { useTableActions } from "./useTableActions";

export { type Seat, type Ban, type CalendarNote, type TableClock, type ScoreState, type ClocksView, type CalendarHoliday, type CalendarView, type SoundTrigger, type SoundPackInfo, type SoundItem, type SoundLibrary, type BookkeepingOptions, type TorchTimerItem, type TorchesState, type TableOptions, type Wizard35Options, type Wizard2eOptions, type WizardCcOptions, type Wizard5eOptions, type WizardBfOptions, type DecalItem, type WallpaperFit, type PictureKind, type PlayerAccount, type RosterEntry } from "./tableTypes";
export { type CombatEntry, type FateEntry, type CombatView, type TurnTimer } from "./combatState";
export { type Visibility, type ContentRequest, type TableRecord, type RecordInput, type RecordPatch } from "./recordTypes";

export type { ViewPull, TokenHealth, MapToken, MapSound, MoveRequest, MapRegion, TrapInfo, HeldToken, TrackedEffect, MapTemplate, TemplateAsk, MapLight, MapSeeing, SceneLightRecord, MapSettings, MapDoor, WallKind, EditWall, MapVfxPropKind, MapVfxProp, TableMap, MapTile, MapLabel, MapGroup, LibraryItem, MapMask, Ping, Float, Bubble, DeathMarker, MapDrawing, MapFx } from "./mapState";
export type { RollTerm, RollMod, RollResult, ModifierStack, DamageCard, ChatKind, ChatVote, ChatReady, ChatLine, ChatPrompt, ReadAloud, RollMode, ChatSend, QuickSlot, KrakenLink } from "./chatTypes";
export type { ShownImage, BookShelf, BookInfo, BookPageRef, BookContents, BookBlock, BookPage, BookSoundRef, PageSounds } from "./bookTypes";
export { type HostInfo, type SignIn, savedSignIn, forgetSignIn, cleanAddress } from "./connection";

export function useSession(requireTable: () => Promise<void>) {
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
  const joiningRef = useRef<WebSocket | null>(null);
  const [requests] = useState(() => createSessionRequests(socketRef));
  const [pendingItems, setPendingItems] = useState<ReadonlySet<string>>(() => new Set());
  const [itemUses] = useState(() => createItemUses(setPendingItems, setError));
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
    itemUses.clear();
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
    dicePacks.disconnect();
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
        // OPEN only means the transport is up. Table actions must wait for
        // the host to accept the seat and send its current permissions.
        joiningRef.current = socket;
        let settled = false;
        let opened = false;
        // Seated at the table (its "ok" came): only then does a close mean a drop to come back from.
        let seated = false;
        // Why the host sent this seat away (kicked, signed in elsewhere): kept past the close.
        let sentAway = "";
        const updates = createPlayUpdates({
          isCurrent: () => generation.current === gen,
          requestFullMap: () => {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "map-resync" }));
          },
          speechSeconds: () => Number(diceStore.settings().speechSeconds) || 0,
          rolling, sound, pingCounter, applyMap, setCombat, setParty, setChat, setFloats, setBubbles,
        });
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
            joiningRef.current = null;
            socketRef.current = socket;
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
            const outcome = itemUses.resume(msg.confirmedUses);
            const history = (msg.chat as ChatLine[]) ?? [];
            setChat(outcome ? [...history, { id: "local", from: "Table", text: outcome.text, at: Date.now(), local: true }] : history);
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
            setError(outcome?.uncertain ? outcome.text : null);
            if (outcome && !outcome.uncertain) {
              setNotice(outcome.text);
              window.setTimeout(() => setNotice(current => current === outcome.text ? null : current), 6000);
            }
            resolve();
            return;
          }
          if (msg.type === "players") setPlayers((msg.players as Seat[]) ?? []);
          if (msg.type === "roster" && Array.isArray(msg.roster)) setRoster(msg.roster as RosterEntry[]);
          // A plain list (the Players window asks again when someone leaves, as a new password takes that player off the
          // table) keeps the last "Done" note, so the GM still sees it; an error or another action replaces it.
          if (msg.type === "accounts")
            setAccounts((was) => ({ list: Array.isArray(msg.accounts) ? (msg.accounts as PlayerAccount[]) : [], note: typeof msg.done === "string" ? msg.done : typeof msg.error === "string" ? "" : was.note, error: typeof msg.error === "string" ? msg.error : "" }));
          if (msg.type === "map" || msg.type === "map-change") return updates.map(msg);
          // The GM's Preload for players: the next map's picture fetched now, into this browser's cache, at the
          // address the map will give when it is shown.
          if (msg.type === "preload" && typeof msg.url === "string" && msg.url.startsWith("/table/image?")) {
            void fetch(`${originRef.current}${msg.url}`, { cache: "force-cache" }).then((response) => response.blob()).catch(() => undefined);
          }
          if (msg.type === "library" && Array.isArray(msg.items)) setLibrary((current) => ({ ...current, [`${msg.module}|${msg.kind}`]: msg.items as LibraryItem[] }));
          if (msg.type === "dice-packs-updated") void dicePacks.refresh(false);
          if (msg.type === "krits" && msg.settings) setKrits(msg.settings as Record<string, string>);
          if (msg.type === "party" && msg.party) return updates.party(msg.party as import("../party/PartySheet").PartyView);
          if (msg.type === "combat" && msg.combat) return updates.combat(withClock(msg.combat as CombatView));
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
            return updates.showFloat(msg.tokenId, Number(msg.amount));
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
          if (msg.type === "chat") return updates.chat(msg as unknown as ChatLine);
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
          if (joiningRef.current === socket) joiningRef.current = null;
          if (socketRef.current === socket) socketRef.current = null;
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
          itemUses.clear(true);
          requests.close("The connection dropped.");
          reconnectRef.current();
        };

        socket.onopen = () => {
          opened = true;
          const checkUses = itemUses.checks();
          socket.send(JSON.stringify({ type: "join", mapProtocol: 1, name: join.name, password: join.password, hostToken: join.hostToken, ...(checkUses.length ? { checkUses } : {}), ...(join.account ? { account: join.account } : {}), ...(join.rejoin ? { rejoin: true } : {}) }));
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
    const socket = socketRef.current ?? joiningRef.current;
    socketRef.current = null;
    joiningRef.current = null;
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
        // A missing interface must not start a headless campaign or claim a
        // player seat. Fail through the same path as other Play/Join errors.
        await requireTable();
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
    [connect, requireTable],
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
        await requireTable();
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
    [connect, requireTable],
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

  const recordOperations = useRecordOperations({ requests, socketRef, send, withManual, itemUses, stateRef });
  const assets = useSessionAssets({ originRef, assetRef, socketRef, send, requests, setSoundTriggers, setSoundPackTriggers });
  const mapActions = useMapActions({ send, setMap });
  const tableActions = useTableActions({ send, manualFor, withManual, setReadAloudNow });
  const { op } = recordOperations;
  const { moveToken, placeToken, setDoor } = mapActions;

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
    ...recordOperations,
    itemPending: (id: string, item: string) => pendingItems.has(itemKey(id, item)),
    ...assets,
    ...mapActions,
    ...tableActions,
    options,
    torches,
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
    canHost: typeof window !== "undefined" && Boolean(window.kraken),
    role,
    selfId,
    hostInfo,
    remoteLabel,
    players,
    roster,
    accounts,
    map,
    party,
    krits,
    library,
    combat,
    calendar,
    clocks,
    theater,
    combatVfx,
    readAloudNow,
    readAloudLog,
    pings,
    floats,
    bubbles,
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
    tableCommand,
    soundscape,
    sceneSound,
    ruleset,
    soundTriggers,
    soundPackTriggers,
    bookShelf,
    imageShown,
    bookSounds,
    bookPageStamps,
    bookContentsStamps,
    // The modifier box beside the tray (the host keeps it, every roll this seat starts reads it).
    modifiers,
    modify: (change: { action: "add" | "remove" | "set" | "clear" | "key" | "mode"; value?: number; label?: string; index?: number; key?: string; on?: boolean; mode?: RollMode }) => send({ type: "modifiers", ...change }),
    quickSlots,
    setQuickSlots: (slots: (QuickSlot | null)[]) => {
      setQuickSlotsState(slots);
      send({ type: "quickslots", slots });
    },
    note,
    clearChat,
    roll,
  };
}

export type Session = ReturnType<typeof useSession>;
