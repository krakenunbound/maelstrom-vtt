const { createTableAudio } = require("./table/audio.cjs");
const { createQuickSlots } = require("./table/quickSlots.cjs");
const { createItemReceipts } = require("./table/itemReceipts.cjs");
const { createBookPages } = require("./table/bookPages.cjs");
const { createTorchTimers } = require("./table/torches.cjs");
const { createSessionLog } = require("./table/sessionLog.cjs");
const { createVotes } = require("./table/votes.cjs");
const { PAUSE_HOLDS, editCharacter, edgeTagged, playerOp } = require("./table/permissions.cjs");
const { createTrapHandlers } = require("./table/traps.cjs");
const { createCombatHandlers } = require("./table/combatHandlers.cjs");
const { createMapHandlers } = require("./table/mapHandlers.cjs");
const { createTableTriggers } = require("./table/triggers.cjs");
const { createTableBooks } = require("./table/books.cjs");
const { createTableChat } = require("./table/chat.cjs");
const { eachAddress, lanAddresses, isLoopback, decideRole, sameSecret } = require("./table/addresses.cjs");
const { text, num } = require("./table/values.cjs");
const { DICE_THEMES, DICE_MATERIALS, DICE_EFFECTS, DICE_FONTS, DICE_INCLUSIONS, DICE_EMBLEMS, diceThrow, diceLook } = require("./table/dice.cjs");
const { MAX_CHAT, CHAT_KINDS, savedChat } = require("./table/chatHistory.cjs");
const { WEB_ROOT, createTableHttp } = require("./table/http.cjs");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");
const { createRecordStore, viewFor, RESERVED_NAMES } = require("./records.cjs");
// The players' view of the party sheet and the records (records.cjs viewFor).
const PLAYER_VIEW = { role: "player", name: "" };
const GM_SEAT = { role: "dm", name: "GM" };
const sameName = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
const characters = require("./characters.cjs");
const { TRIGGERS_VERSION } = require("./soundCatalog.cjs");
const { createDice } = require("./dice.cjs");
const { createModifiers, run: modifierScope } = require("./modifiers.cjs");
const { siege, siegeCheck, levelUp, changeClass, dropOnCharacter, importCharacter } = require("./siege.cjs");
const worldbuilding = require("./worldbuilding.cjs");
const dnd5e = require("./dnd5e.cjs");
const { createMapStream } = require("./mapStream.cjs");
const { createMapState, playerColor } = require("./mapState.cjs");
const { createPrefsStore } = require("./prefs.cjs");
const { createTheaterStore } = require("./theater.cjs");
const party = require("./party.cjs");
const { createCombat } = require("./combat.cjs");
const { modulePicture, prepareModule } = require("./importers/fgModule.cjs");
const languages = require("../shared/text/languages.mjs");

const MAX_CLIENTS = 16;

// saved: { chat, map, records, dice } from an earlier session. map holds each
// scene's tokens and doors (mapState.cjs).
// onChange(kind, event) tells the host which deadline applies. Only changed
// records travel to the journal, and only the host writes campaign files.
function createTableServer({ saved = {}, archive = null, onChange = () => undefined, webRoot = WEB_ROOT, art = null, decals = null, wallpapers = null, gmIcons = null, towers = null, dicePacks = null, tiles = null, sounds = null, books = null, ruleset = "", accounts = null, prefs: prefsStore = null, studioPicture = null, ownMaps = null, playerArt = null } = {}) {
  // Each person's own settings (prefs.cjs): their colour and dice. Kept by the app for every campaign; in memory without a file.
  const prefs = prefsStore ?? createPrefsStore(null, diceLook);
  const prefsKey = (client) => (client.role === "dm" ? "@gm" : client.name);
  let password = "";
  let hostToken = "";
  let relaySecret = "";
  let image = null;
  let imageVersion = 0;
  // Staged map pictures uploaded ahead of the matching "scene" WS commit so live artwork
  // never changes before the scene metadata, walls, and tokens switch atomically.
  const stagedImages = new Map();
  // A map's picture sent ahead (the GM's Preload for players): kept under its content's hash, so the address the
  // players fetch now is the one the map gives when it is shown, already in their browser's cache.
  let preloaded = null;
  const hashOf = (bytes) => crypto.createHash("sha1").update(bytes).digest("hex").slice(0, 16);
  const rememberStagedImage = (entry) => {
    stagedImages.set(entry.hash, entry);
    while (stagedImages.size > 4) {
      const oldest = stagedImages.keys().next().value;
      if (oldest === undefined) break;
      stagedImages.delete(oldest);
    }
  };
  let scene = null;
  // The table map the GM stopped sharing (FG's Share off): the players are sent no map while it is.
  // The maps held back from the players (Share off), each by its scene id (an older save kept one).
  const heldBack = new Set([...(Array.isArray(saved.heldBack) ? saved.heldBack : []), ...(typeof saved.hiddenSceneId === "string" ? [saved.hiddenSceneId] : [])].filter((id) => typeof id === "string").map((id) => id.slice(0, 80)).slice(0, 500));
  const holdBack = (id, on) => {
    if (on) heldBack.add(id);
    else heldBack.delete(id);
  };
  const sceneHiddenNow = () => Boolean(scene && heldBack.has(scene.id));
  // FG's share with chosen players: a map shared with some of them only (scene id -> their names); none: everyone.
  const sharedTo = new Map(Object.entries(saved.sharedTo && typeof saved.sharedTo === "object" ? saved.sharedTo : {}).filter(([, names]) => Array.isArray(names) && names.length).map(([id, names]) => [id, names.map((name) => String(name)).slice(0, 40)]));
  // Whether this seat is shown no map: held back from everyone, or shared with others alone.
  const hiddenFor = (client) => client.role !== "dm" && (sceneHiddenNow() || Boolean(scene && sharedTo.get(scene.id) && !sharedTo.get(scene.id).some((name) => String(name).toLowerCase() === String(client.name ?? "").toLowerCase())));
  const emptyView = () => ({ sceneId: null, tokens: [], doors: [], vision: null, sight: false, locked: false, darkness: 0, lights: [], seeing: [], sceneLights: [], drawings: [], labels: [], tiles: [], fx: [], groups: [] });
  let stopped = false;
  const clients = new Map();
  const itemReceipts = createItemReceipts();
  // Players whose connection dropped, their seats kept for a reconnect (linger below), by name.
  const lingering = new Map();
  const tokenArt = new Map();
  const chat = savedChat(saved.chat);
  const {
    shelf,
    bookSounds,
    setBookSound,
    activeBookId,
    requireActiveBook,
    bookOfPath,
    seesImage,
    shelfView,
    fits,
    canRead,
    shelfFor,
    canSeePicture,
    sharedBookNames,
    activateBook,
    moduleSet,
    shareBook,
    showImage,
    hideImage,
    startBookLoader,
    stopBookLoader,
    detachShelf,
  } = createTableBooks({
    GM_SEAT,
    saved,
    books,
    sounds,
    ruleset,
    prefs,
    clients,
    sameName,
    getRecords: () => records,
    getCalendar: () => calendar,
    getStopped: () => stopped,
    recordFor: (record, seat) => recordFor(record, seat),
    seatOf,
    ownMapFile: (file) => ownMapFile(file),
    applyGameStores: () => applyGameStores(),
    send,
    onChange,
  });
  // When each seat last cleared its chat (/clear), by name (the GM's as "@gm"):
  // its screen shows only newer lines, also after a restart. The table's own
  // record (the agent's chat log) keeps them.
  const chatCleared = new Map(Object.entries(saved.chatCleared && typeof saved.chatCleared === "object" ? saved.chatCleared : {}).filter(([, at]) => Number.isFinite(at)));
  const clearKey = (client) => (client.role === "dm" ? "@gm" : client.name);
  const { cleanSlot, cleanSlots, quickSlots, slotsFor } = createQuickSlots({
    saved, clearKey,
  });
  const { bookContents, bookEdits, setBookPage, pageFor, searchBook, findInBooks, contentsFor, setBookContents } = createBookPages({
    saved, onChange, books, clients, shelf, canRead, cleanSlot, seatOf, send, getRecords: () => records,
  });
  // Who may not sit here (the GM's Ban, kept with the campaign): a name, and the address it came from (never this computer's).
  const bans = (Array.isArray(saved.bans) ? saved.bans : [])
    .filter((ban) => ban && (typeof ban.name === "string" || typeof ban.address === "string"))
    .slice(0, 200)
    .map((ban) => ({ name: text(ban.name, "").slice(0, 24), address: text(ban.address, "").slice(0, 60), at: num(ban.at, 0) }));
  const audio = createTableAudio({
    saved, sounds, currentScene: () => scene, broadcast, onChange,
    sendToGM(message) {
      for (const [ws, client] of clients) if (client.role === "dm") send(ws, message);
    },
  });
  const {
    getOptions,
    getSoundTriggers,
    getPackSwitches,
    optionsOut,
    gameOptionsNow,
    houseRule,
    applyGameStores,
    setOptions,
    setTriggers,
    packTriggers,
    triggersNow,
    setPackTrigger,
  } = createTableTriggers({
    GM_SEAT,
    saved,
    ruleset,
    decals,
    wallpapers,
    gmIcons,
    towers,
    sounds,
    clients,
    getRecords: () => records,
    rulesetManifest: () => rulesetManifest(),
    cleanSlot,
    getBookkeepingApi: () => bookkeepingApi,
    getTorchClocks: () => torchClocks,
    syncTorches: (force) => syncTorches(force),
    resetTurnTimer: () => resetTurnTimer(),
    sendMaps,
    sendParty: () => sendParty(),
    sendCombat: () => sendCombat(),
    addChat: (entry) => addChat(entry),
    send,
    broadcast,
    onChange,
  });
  // The seat whose request is being handled now (and when).
  let asking = null;
  // Each sitting of the campaign (the Session Log): when it began; its chat is archived when the table closes
  // (archive: the campaign folder's chat logs, from the backend; kept here when there is none).
  const sessions = (Array.isArray(saved.sessions) ? saved.sessions : []).filter((item) => item && typeof item.id === "string" && Number.isFinite(Number(item.started))).slice(-199).map((item) => ({ id: item.id.slice(0, 24), started: Number(item.started), ...(Number(item.ended) ? { ended: Number(item.ended) } : {}), ...(item.archived ? { archived: true } : {}) }));
  const thisSession = { id: `s${Date.now().toString(36)}`, started: Date.now() };
  sessions.push(thisSession);
  const archived = new Map();
  const sessionStore = archive ?? { save: (id, lines) => archived.set(id, lines), read: (id) => archived.get(id) ?? null };
  // A record as a seat is sent it: the GM's copy says when the players see it through its shared book (viaBook).
  const recordFor = (record, seat) => {
    const seen = viewFor(record, seat);
    return seat.role === "dm" && record.visibility === "gm" && record.source && record.type !== "npc" && sharedBookNames().has(record.source) ? { ...seen, viaBook: true } : seen;
  };
  const isSeatOrAccountName = (wanted) => {
    const low = String(wanted ?? "").trim().toLowerCase();
    if (!low) return false;
    if (accounts?.has?.(low)) return true;
    if (lingering.has(low)) return true;
    for (const seat of clients.values()) if (seat.joined && sameName(seat.name, low)) return true;
    return false;
  };
  const records = createRecordStore({
    saved: saved.records,
    onChange: change => onChange("records", change),
    alsoSeen: (record) => Boolean(record.source) && record.type !== "npc" && sharedBookNames().has(record.source),
    nameTaken: isSeatOrAccountName,
  });
  // A Worldbuilding campaign's characters made before it had its own sheet (C&C-shaped, no data.ruleset) move onto it once.
  worldbuilding.migrateCampaign(records, ruleset);
  const dice = createDice(saved.dice);
  // Each seat's modifier stack (FG's modifier box and keys), read by every roll the seat starts.
  const rulesetManifest = () => {
    try {
      return require("../shared/rulesets/registry.mjs").rulesetFor(ruleset);
    } catch {
      return null;
    }
  };
  const { keysFor: modifierKeysFor, stackFor: modifierStackFor } = require("../shared/rulesets/modifiers.mjs");
  const modifiers = createModifiers({
    saved: saved.modifiers,
    keysFor: () => modifierKeysFor(rulesetManifest()),
    kindsFor: () => modifierStackFor(rulesetManifest()).kinds,
    onChange: (key, stack) => {
      for (const [ws, client] of clients) if (client.joined && clearKey(client) === key) send(ws, { type: "modifiers", modifiers: stack });
      onChange("table");
    },
  });
  // A roll the seat makes with its stack read (an attack, a check, a save: the rules' own d20 rolls).
  const actRoll = (formula, kind = "roll", label = "", options = {}) => modifiers.roll(dice, formula, modifierStackFor(rulesetManifest()).on ? kind : "none", label, options);
  // A character's race and class token (Kraken's pair), when it has no picture of its own.
  const artForCharacter = (data) => {
    if (!art || !data) return null;
    const cls = data.class ?? Object.values(data.packages ?? {}).find((pkg) => pkg && pkg.levels)?.name ?? "";
    return require("./characterArt.cjs").pickArt(art.list("token"), data.race ?? data.species, cls)?.id ?? null;
  };
  // Shared Combat Tracker lookup for both the table map and GM image windows (matches tokenId, or recordId for characters
  // so effects like lit torches, conditions, and health always follow a PC across maps and GM image windows).
  const combatForToken = (tokenId, recordId = "") => {
    const entry =
      combat.entries().find((item) => item.tokenId === tokenId) ??
      (recordId && records.get(recordId)?.type === "character"
        ? combat.entries().find((item) => item.recordId === recordId)
        : null);
    if (!entry) return null;
    const concentrating = entry.recordId ? String(records.get(entry.recordId)?.data?.concentration ?? "").trim() : "";
    return { health: combat.health(entry), active: combat.active() === entry.id, effects: entry.effects, ...(concentrating ? { concentrating } : {}) };
  };
  const activeCombatRecord = () => {
    const entry = combat.entries().find((item) => item.id === combat.active());
    return entry && !entry.tokenId ? (entry.recordId ?? null) : null;
  };
  const map = createMapState({
    saved: saved.map,
    records,
    onChange: kind => {
      onChange(kind === "editor" ? "editor" : "table");
      sendMaps();
    },
    hasArt: (id) => tokenArt.has(id),
    isVideoArt: (id) => String(tokenArt.get(id)?.mime ?? "").startsWith("video/"),
    hasPicture: (id) => Boolean(art && art.has(id)),
    artFor: (data) => artForCharacter(data),
    creatureArtFor: (record) => (art?.creature ? art.creature(record, record.id, "token") : null),
    // The art library's pictures, for a token's picture picked at random from a folder (its record's tokenRandom).
    artIds: () => (art ? art.list().map((item) => item.id) : []),
    hasTile: (id) => Boolean(tiles && tiles.has(id)),
    // An NPC/PC token's health, effects (including lit torches!), and active turn come from the tracker.
    combatFor: combatForToken,
    // The active creature's record, for a token that stands for it, only when its entry has no token of its own
    // (else every token of that record would light up as the active turn).
    activeRecord: activeCombatRecord,
    colorOf: (name) => tokenColorOf(name),
    tableOptions: getOptions,
    clockNow: () => (calendar ? calendar.clock() : null),
    onRegion: (event) => regionSprang(event, false),
    // A map with Share off: its doors are the GM's to hear; one shared with chosen players: theirs and the GM's.
    onDoor: (event) => doorMoved({ ...event, secret: Boolean(event.secret || (scene && sceneHiddenNow())), audience: (scene && sharedTo.get(scene.id)) || null }),
    // On the combat tracker (by its token, or a character's record): its path this turn is drawn.
    // A turn's path shows while the fight is on (moves made before it, the GM setting the scene, are no one's turn).
    onTracker: (token) => Boolean(combat.active?.()) && combat.entries().some((entry) => entry.tokenId === token.id || (token.recordId && !entry.tokenId && entry.recordId === token.recordId)),
    // A token's side changed (its menu, a tool): its tracker entry follows.
    onHidden: (token) => {
      for (const entry of combat.entries()) if (entry.tokenId === token.id && Boolean(entry.hidden) !== Boolean(token.hidden)) combat.update(entry.id, { hidden: Boolean(token.hidden) }, { role: "dm", name: "GM" });
    },
    onFaction: (token) => {
      for (const entry of combat.entries()) if (entry.tokenId === token.id && entry.faction !== token.faction) combat.update(entry.id, { faction: token.faction }, { role: "dm", name: "GM" });
    },
  });

  // The GM's image window (FG's: any image opened from the Images list, a book
  // or the Library): the same master as the table's (one state, keyed by the
  // image's scene id), shown to the GM alone until it is put in play. While
  // it is open, the GM's map tools work on it; the players keep the table's.
  const prep = createMapState({
    saved: null,
    records,
    sharedWith: map,
    onChange: kind => {
      onChange(kind === "editor" ? "editor" : "table");
      sendMaps();
    },
    hasArt: (id) => tokenArt.has(id),
    isVideoArt: (id) => String(tokenArt.get(id)?.mime ?? "").startsWith("video/"),
    hasPicture: (id) => Boolean(art && art.has(id)),
    artFor: (data) => artForCharacter(data),
    creatureArtFor: (record) => (art?.creature ? art.creature(record, record.id, "token") : null),
    // The art library's pictures, for a token's picture picked at random from a folder (its record's tokenRandom).
    artIds: () => (art ? art.list().map((item) => item.id) : []),
    hasTile: (id) => Boolean(tiles && tiles.has(id)),
    combatFor: combatForToken,
    activeRecord: activeCombatRecord,
    colorOf: (name) => tokenColorOf(name),
    tableOptions: getOptions,
    clockNow: () => (calendar ? calendar.clock() : null),
    onRegion: (event) => regionSprang(event, true),
    // A door in the GM's image window (no player is on it): its line and its sound for the GM alone.
    onDoor: (event) => doorMoved({ ...event, secret: true }),
  });
  // FG's play test: the GM sees the image as a player would, through a test
  // token's eyes ("@test" owns it), and moves it as a player moves.
  // The GM's own looks at the map as a player (a play test, the vision preview) always see by line of sight: a
  // token sees only what it can see, even on a map whose line of sight the GM has switched off for the table.
  const TEST_SEAT = { role: "player", name: "@test", looking: true };
  // Player vision preview: the players' view (all their tokens), no test token.
  const PREVIEW_SEAT = { role: "player", name: "@preview", everyone: true, looking: true };
  let testing = false;
  let previewing = false;
  // Maps whose own vision preview has been put on once this sitting (the GM may turn it off after).
  const previewedMaps = new Set();
  // View as: the preview through one token's eyes, one player's eyes, or every player's.
  let previewAs = "";
  let previewTokenId = "";
  const previewSeat = () =>
    previewTokenId
      ? { role: "player", name: "@preview", tokenId: previewTokenId, looking: true }
      : previewAs
        ? { role: "player", name: previewAs, looking: true }
        : PREVIEW_SEAT;
  const gmMap = () => (prep.scene() ? prep : map);
  const mapOf = (client) => (client.role === "dm" ? gmMap() : map);

  // The combat tracker: each seat is sent its own view (combat.cjs viewFor).
  const combat = createCombat({
    saved: saved.combat,
    table: () => combatTable,
    onChange: () => {
      leaveDeathMarkers();
      onChange("combat");
      sendCombat();
      sendMaps();
    },
  });
  // The Effects list's actions (electron/effects.cjs): made once the agent handle exists.
  let effectsApi = null;
  const effects = () => (effectsApi ??= require("./effects.cjs").createEffects(agentHandle));
  // Bookkeeping (electron/bookkeeping.cjs): ammunition, consumables, rations, light, the load, rest.
  let bookkeepingApi = null;
  const bookkeeping = () => (bookkeepingApi ??= require("./bookkeeping.cjs").createBookkeeping(agentHandle));
  // A creature that dies on the tracker leaves a death marker where its token
  // stands (FG's Death Markers): its type's set, the default's else; a
  // character does not. Those dead already when the table opens are known.
  const deadKnown = new Set();
  let deadReady = false;
  function leaveDeathMarkers() {
    const { markerFor } = require("../shared/map/deathMarkers.mjs");
    for (const entry of combat.entries()) {
      const dead = ["Dead", "Destroyed"].includes(combat.health(entry).status);
      if (!dead) {
        deadKnown.delete(entry.id);
        continue;
      }
      if (deadKnown.has(entry.id)) continue;
      deadKnown.add(entry.id);
      if (!deadReady) continue;
      const settings = getOptions().deathMarkers;
      const record = entry.recordId ? records.get(entry.recordId) : null;
      if (!settings?.on || record?.type === "character" || entry.faction === "friend") continue;
      const token = map.tokens().find((item) => item.id === entry.tokenId) ?? (entry.recordId ? map.tokens().find((item) => item.recordId === entry.recordId) : null);
      // A creature the players never saw leaves nothing for them to find (nor its name).
      if (!token || !map.scene() || token.hidden || entry.hidden) continue;
      const marker = markerFor(settings, record, entry.name);
      if (!marker) continue;
      try {
        map.addDeathMarker({ ...marker, x: token.x, y: token.y, size: Math.max(1, token.squares ?? 1), name: entry.name }, { role: "dm", name: "Combat" });
      } catch {
        /* no scene */
      }
    }
    deadReady = true;
  }
  // The campaign's calendar (calendar.cjs): today's date, the time, and the notes on its days.
  const calendar = require("./calendar.cjs").createCalendar({
    saved: saved.calendar,
    ruleset,
    onChange: () => {
      onChange("table");
      for (const [ws, client] of clients) send(ws, { type: "calendar", calendar: calendar.view(seatOf(client)) });
      // Update maps live when a scene has clock-synced outdoor lighting turned on.
      sendMaps();
    },
    // Game time moved on: effects with a duration count it down, on the tracker
    // and on tokens out of the fight (a torch burns its hour of game time).
    onTime: (minutes) => passGameTime(minutes),
  });
  function passGameTime(minutes) {
    // A day that ends is eaten and drunk for (bookkeeping: rations and water).
    const fed = bookkeepingApi ? bookkeepingApi.timePassed(minutes).catch(() => undefined) : Promise.resolve();
    // A lantern that burns out in this time is filled from its bearer's oil and lit again (bookkeeping: light).
    const burning = bookkeeping().burningOut(Math.floor((Math.max(0, Number(minutes) || 0) * 60) / combat.roundSeconds()));
    const rounds = combat.passTime(minutes);
    if (rounds <= 0) return;
    for (const token of map.tokensWithEffects()) map.setEffectsOn(token, combat.tickList(token.effects ?? [], rounds, token));
    // After the day's meals are kept (both change the bearer's pack).
    if (burning.length) void fed.then(() => bookkeeping().relight(burning)).catch(() => undefined);
  }
  // Progress clocks and the Score panel (clocks.cjs): every seat sees the clocks shown to it.
  const clocks = require("./clocks.cjs").createClocks({
    saved: saved.clocks,
    onChange: () => {
      onChange("table");
      for (const [ws, client] of clients) send(ws, { type: "clocks", clocks: clocks.view(seatOf(client)) });
    },
    say: (line, from, secret) => agentHandle.say(line, from, secret),
  });
  // Theater of the Mind / Scene Stage (theater.cjs): pre-built reusable Acts & optional Landing Scene (OFF by default).
  const theater = createTheaterStore(saved.theater);
  function sendTheater() {
    onChange("table");
    for (const [ws, client] of clients) if (client.joined) send(ws, { type: "theater", theater: theater.viewFor(seatOf(client)) });
  }
  const {
    emitCombatVfx,
    understoodBy,
    heard,
    forPlayer,
    seesLine,
    seesRecordArt,
    campaignArtUsed,
    manualOf,
    withManual,
    addChat,
    sharedText,
    chatFor,
    rollDice,
    postPrompt,
    promptRoll,
    readAloud,
  } = createTableChat({
    clients,
    chat,
    chatCleared,
    clearKey,
    prefs,
    prefsKey,
    art,
    sounds,
    sameName,
    isSeatOrAccountName,
    getRecords: () => records,
    getDice: () => dice,
    getModifiers: () => modifiers,
    actRoll,
    getMap: () => map,
    getCombat: () => combat,
    getOptions,
    getAsking: () => asking,
    getAgentHandle: () => agentHandle,
    triggersNow,
    artForCharacter,
    hiddenFor,
    seatOf,
    send,
    broadcast,
    onChange,
  });
  const {
    turnTimerState,
    resetTurnTimer,
    stopCombatTimers,
    combatFor,
    sendCombat,
    sendParty,
    floatScan,
    entryOfToken,
    tokenOfEntry,
    castWithTemplate,
    handleCombatMessage,
  } = createCombatHandlers({
    GM_SEAT,
    PLAYER_VIEW,
    clients,
    records,
    prefs,
    getMap: () => map,
    getCombat: () => combat,
    getOptions,
    getStopped: () => stopped,
    getAgentHandle: () => agentHandle,
    effects,
    syncTorches: (force) => syncTorches(force),
    hiddenFor,
    seatOf,
    forPlayer,
    tokenColorOf,
    emitCombatVfx,
    withManual,
    send,
  });
  const { doorMoved, regionSprang, resolveTrap } = createTrapHandlers({
    GM_SEAT,
    records,
    clients,
    sounds,
    getMap: () => map,
    getCombat: () => combat,
    getSoundTriggers,
    getAgentHandle: () => agentHandle,
    entryOfToken,
    effects,
    addChat,
    send,
    broadcast,
    sameName,
  });

  // Each seat is sent its own view of the map (mapState viewFor), once per
  // burst of changes.
  let mapsPending = false;
  // The play test: a test token (a player's, "@test") on the GM's map, and the
  // GM's view becomes that player's; off, the test token goes.
  function setPlaytest(on, at) {
    const working = gmMap();
    if (!working.scene()) throw new Error("Open an image first.");
    const seat = { role: "dm", name: "GM" };
    for (const token of working.tokens().filter((item) => item.owner === TEST_SEAT.name)) working.remove(token.id, seat);
    testing = Boolean(on);
    if (!testing) return;
    const x = Number(at?.x);
    const y = Number(at?.y);
    working.place({ name: "Test player", owner: TEST_SEAT.name, faction: "friend", ...(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : {}) }, seat);
  }
  const { torchClocks, torchListFor, sendTorches, syncTorches, torchAction, lightPresetOf } = createTorchTimers({
    saved, hiddenFor, clients, map, prep, combat, bookkeeping, sendCombat, sendMaps, addChat, send, getOptions,
  });
  const torchInterval = setInterval(() => syncTorches(false), 1000);
  torchInterval.unref?.();

  function sendMapView(ws, client, view) {
    send(ws, client.mapStream ? client.mapStream.encode(view) : { type: "map", ...view });
  }

  // Merge simultaneous resyncs. A routine map change always reaches all seats.
  const resyncs = new Set();
  let allSeats = false;
  function sendMaps(only) {
    if (only) resyncs.add(only);
    else allSeats = true;
    if (mapsPending) return;
    mapsPending = true;
    setImmediate(() => {
      mapsPending = false;
      const targets = allSeats ? null : new Set(resyncs);
      resyncs.clear();
      allSeats = false;
      floatScan();
      syncTorches(false);
      let explored = false;
      for (const [ws, client] of clients) {
        if (targets && !targets.has(ws)) continue;
        if (client.role !== "dm") {
          const hidden = hiddenFor(client);
          const view = hidden ? emptyView() : map.viewFor(seatOf(client), client.assetToken);
          sendMapView(ws, client, view);
          // Fog of war: what this player sees now joins what they have seen (kept here, sent to them alone).
          const remembers = getOptions().tokenFog !== "off";
          if (!hidden && remembers && view.vision && map.explore(client.name, view.vision)) explored = true;
          if (!hidden) sendExplored(ws, client, map, remembers ? client.name : null);
          continue;
        }
        const working = gmMap();
        const view = working.viewFor(testing ? TEST_SEAT : previewing ? previewSeat() : seatOf(client), client.assetToken);
        sendMapView(ws, client, { ...view, prep: working === prep ? working.scene()?.id ?? null : null, testing, previewing, previewAs: previewing ? previewAs : "", previewTokenId: previewing ? previewTokenId : "", sceneHidden: sceneHiddenNow() });
        // The GM's player vision preview shows every player's explored areas together (or that token/player's alone).
        const exploredKey = previewing ? (previewTokenId ? (working.tokens().find((t) => t.id === previewTokenId)?.owner || "") : previewAs || "*") : null;
        sendExplored(ws, client, working, exploredKey);
      }
      if (explored) onChange("table");
    });
  }
  // A seat's explored areas of the scene, sent when they change (not with every map).
  function sendExplored(ws, client, working, who) {
    const sceneId = working.scene()?.id ?? null;
    const key = who === null ? `${sceneId}|none` : `${sceneId}|${who}|${working.exploredVersion(who)}`;
    if (client.exploredKey === key) return;
    client.exploredKey = key;
    send(ws, { type: "explored", sceneId, polygons: who === null ? [] : working.exploredFor(who) });
  }

  function seatOf(client) {
    const color = prefs.get(prefsKey(client)).color;
    return { role: client.role, name: client.name, ...(color ? { color } : {}) };
  }

  // The games registered from packs (their definitions), for the welcome.
  function packGamesNow() {
    try {
      return require("../shared/rulesets/registry.mjs").packGames();
    } catch {
      return [];
    }
  }
  // A 5E character's numbers are worked out by its rules (derive) and kept; when the campaign opens they are worked
  // out once more, so a sheet saved before the rules gained a figure (speed's total) shows it without an edit.
  setImmediate(() => {
    if (stopped) return;
    const characters = records.list({ type: "character" }).filter((record) => dnd5e.is5e(record));
    if (!characters.length) return;
    dnd5e
      .rules5e()
      .then((rules) => {
        if (stopped) return;
        for (const record of characters) {
          const now = records.get(record.id);
          if (!now) continue;
          const fresh = rules.derive(structuredClone(now.data));
          if (JSON.stringify(fresh) !== JSON.stringify(now.data)) records.update(record.id, { data: fresh }, GM_SEAT, { replace: true });
        }
      })
      .catch(() => undefined);
  });
  startBookLoader();

  // Each seat hears only about records it may see. A record that stops being
  // visible to a seat is removed from that seat.
  records.subscribe(({ kind, record, before }) => {
    for (const [ws, client] of clients) {
      const seat = seatOf(client);
      const sees = kind === "upsert" && records.seenBy(record, seat);
      if (sees) send(ws, { type: "record", record: recordFor(record, seat) });
      else if ((before && records.seenBy(before, seat)) || kind === "delete") send(ws, { type: "record-gone", id: record.id });
    }
    // A token's health dot follows its record.
    if (map.tokens().some((token) => token.recordId === record.id)) sendMaps();
    if (record.id === party.PARTY_ID || record.type === "character") sendParty();
    if (record.type === "character" || before?.type === "character") sendRoster();
    // Concentration ended on the sheet (or a card, or a long rest): its effects end too.
    if (kind === "upsert" && record.type === "character" && String(before?.data?.concentration ?? "").trim() && !String(record.data?.concentration ?? "").trim()) combat.concentrationCleared(record.id);
    if (combat.entries().some((entry) => entry.recordId === record.id)) sendCombat();
  });

  const { server, storeTiles, ownMapId, ownMapFile } = createTableHttp({
    webRoot, art, decals, wallpapers, gmIcons, towers, dicePacks, tiles, sounds, books, ruleset,
    studioPicture, ownMaps, playerArt, hiddenFor, clients, tokenArt, shelf, activeBookId, seesImage,
    shelfView, fits, canRead, shelfFor, canSeePicture, pageFor, searchBook, findInBooks, contentsFor,
    records, artForCharacter, map, seesRecordArt, campaignArtUsed, send, broadcast, packTriggers,
    currentPictures: () => ({ image, preloaded }), currentTriggers: getSoundTriggers,
  });

  const { handleMapMessage } = createMapHandlers({
    TEST_SEAT,
    clients,
    records,
    audio,
    map,
    prep,
    sharedTo,
    previewedMaps,
    stagedImages,
    getScene: () => scene,
    setSceneValue: (next) => { scene = next; },
    getImage: () => image,
    setImageValue: (next) => { image = next; },
    getPreloaded: () => preloaded,
    setPreloadedValue: (next) => { preloaded = next; },
    bumpImageVersion: () => { imageVersion += 1; },
    getTesting: () => testing,
    setTesting: (v) => { testing = v; },
    getPreviewing: () => previewing,
    setPreviewing: (v) => { previewing = v; },
    setPreviewAs: (v) => { previewAs = v; },
    setPreviewTokenId: (v) => { previewTokenId = v; },
    getCombat: () => combat,
    gmMap,
    mapOf,
    hiddenFor,
    holdBack,
    setPlaytest,
    seatOf,
    speaksAs,
    playerColorOf,
    relayRuler,
    storeTiles,
    broadcastScene,
    sendMaps,
    sendCombat,
    syncTorches,
    lightPresetOf,
    effects,
    bookkeeping,
    resolveTrap,
    addChat,
    onChange,
    send,
  });

  const wss = new WebSocketServer({ server, maxPayload: 8 * 1024 * 1024 });
  // The http server's errors (a port in use) come here too; listen() reports them.
  wss.on("error", () => {});

  function send(ws, message) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  }

  function broadcast(message, except) {
    const data = JSON.stringify(message);
    for (const ws of clients.keys()) {
      if (ws !== except && ws.readyState === ws.OPEN) ws.send(data);
    }
  }

  function playerList() {
    // away: gone quiet (/afk, or idle); hand: a raised hand for the GM; lost: the connection dropped, a reconnect is awaited.
    const seat = (client, lost) => ({ id: client.id, name: client.name, role: client.role, ...(client.afk ? { afk: true } : {}), ...(client.idle ? { idle: true } : {}), ...(client.handUp ? { hand: true } : {}), ...(lost ? { lost: true } : {}) });
    return [...[...clients.values()].map((client) => seat(client, false)), ...[...lingering.values()].map((held) => seat(held.client, true))];
  }

  // The GM's account controls, for the Players window and the agent.
  function accountAction(input) {
    if (!accounts) throw new Error("This table keeps no accounts.");
    const action = String(input?.action ?? "list");
    const name = text(input?.name, "").slice(0, 24);
    let done = null;
    if (action === "create") done = accounts.create(name, String(input?.password ?? ""), { signIn: false }).name;
    else if (action === "password") done = accounts.setPassword(name, String(input?.password ?? "")).name;
    else if (action === "remove") {
      done = accounts.remove(name).name;
      prefs.remove(done);
    }
    else if (action !== "list") throw new Error("action is list, create, password or remove.");
    // A new password or a removed account takes the seat signed in with the old one off the table (MVT-20261128-134).
    if (done && (action === "password" || action === "remove")) kick(done, { reason: action === "remove" ? "The GM has removed your account." : "The GM has changed your password: sign in again." });
    const seated = new Set([...clients.values()].filter((item) => item.role === "player").map((item) => item.name.toLowerCase()));
    return { ...(done ? { done: `${action} ${done}` } : {}), accounts: accounts.list().map((row) => ({ ...row, seated: seated.has(row.name.toLowerCase()) })) };
  }

  // FG's character list: every character at the table, for the portrait bar
  // and Character Selection. Everyone is told only the face of each: name,
  // portrait, species, class and level, who holds it, and whether they are
  // seated. A character no one holds ("Server" in FG) a player may take.
  function rosterView(player = false) {
    const seated = new Set([...clients.values(), ...[...lingering.values()].map((held) => held.client)].filter((item) => item.joined && item.role === "player").map((item) => item.name));
    return records
      .list({ type: "character" })
      .filter((record) => !player || record.visibility !== "gm")
      .map((record) => {
        const data = record.data ?? {};
        // Its classes where its game's manifest says it keeps them (no game known here).
        const { rulesetOfRecord } = require("../shared/rulesets/registry.mjs");
        const classes = require("../shared/rulesets/summary.mjs").classLine(rulesetOfRecord(data.ruleset), data);
        return {
          id: record.id,
          name: record.name,
          owner: record.owner,
          // No one holds it: released to the players (they may look it over and take it), or the GM's own.
          released: !record.owner && record.visibility !== "gm",
          online: Boolean(record.owner) && seated.has(record.owner),
          portrait: typeof data.portrait === "string" ? data.portrait : null,
          species: String(data.race ?? data.species ?? ""),
          classes,
          level: Number(data.level) || 0,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  function sendRoster(except) {
    const views = new Map();
    for (const [ws, client] of clients) {
      if (ws === except || ws.readyState !== ws.OPEN) continue;
      const player = client.role !== "dm";
      if (!views.has(player)) views.set(player, JSON.stringify({ type: "roster", roster: rosterView(player) }));
      ws.send(views.get(player));
    }
  }

  // Who a player speaks and rolls as (FG's identity list): one of the characters
  // they hold, or themselves ("").
  function speaksAs(client, name) {
    const wanted = text(name, "").slice(0, 120);
    if (!wanted) return "";
    return records.list({ type: "character", owner: client.name }).some((record) => record.name === wanted) ? wanted : "";
  }

  // A player takes a character no one holds (FG's Character Selection): it
  // becomes theirs, seen by them and the GM.
  function takeCharacter(client, id) {
    if (client.role === "dm") throw new Error("The GM gives a character to a player by setting its owner.");
    const record = records.get(text(id, ""));
    if (!record || record.type !== "character") throw new Error("There is no such character.");
    if (record.owner && record.owner !== client.name) throw new Error(`${record.name} is ${record.owner}'s.`);
    // A character no one holds may be taken once the GM has released it (the GM's own stay the GM's).
    if (!record.owner && record.visibility === "gm") throw new Error(`${record.name} is the GM's: ask the GM to release it.`);
    const taken = records.update(record.id, { owner: client.name, visibility: "owner" }, { role: "dm", name: "GM" });
    map.reown(record.id, client.name);
    sendRoster();
    return taken;
  }

  // The GM's say over a character: give (assign) it to a player (they hold it: Brenda plays Steve's tonight),
  // release it (no one holds it; players may look it over and take it: the pregens for a player whose
  // character died), or keep it (the GM's own, hidden from players). Its tokens on every map follow.
  function characterOwner(id, action, player = "") {
    const record = records.get(text(id, ""));
    if (!record || record.type !== "character") throw new Error("There is no such character.");
    const name = text(player, "").trim().slice(0, 40);
    let patch;
    if (action === "give") {
      if (!name) throw new Error("Give it to whom? A player's name.");
      patch = { owner: name, visibility: "owner" };
    } else if (action === "release") patch = { owner: "", visibility: "all" };
    else if (action === "keep") patch = { owner: "", visibility: "gm" };
    else throw new Error("give, release or keep?");
    const changedRecord = records.update(record.id, patch, { role: "dm", name: "GM" });
    map.reown(record.id, patch.owner);
    sendRoster();
    return changedRecord;
  }

  // The scene a player is sent: the map and lights. Walls stay on the host
  // and tokens come with the player's map view.
  function sceneFor(client) {
    if (!scene) return null;
    // Not shared: a player is sent no map.
    if (hiddenFor(client)) return null;
    const { walls, tokens, lights, regions: _regions, ...shown } = scene;
    return {
      ...shown,
      image: image ? `/table/image?token=${client.assetToken}&v=${image.hash ?? imageVersion}` : null,
      video: Boolean(image && image.mime.startsWith("video/")),
    };
  }

  function broadcastScene() {
    for (const [ws, client] of clients) {
      if (client.role === "dm") continue;
      send(ws, { type: "scene", scene: sceneFor(client) });
    }
  }

  function removeClient(ws) {
    const client = clients.get(ws);
    if (!client) return;
    clients.delete(ws);
    if (client.joined && client.role === "player" && !client.leaving) {
      addChat({ id: "table", from: "Table", text: `${client.name} has disconnected.`, at: Date.now(), kind: "story" });
    }
    broadcast({ type: "players", players: playerList() });
    if (client.role === "player") sendRoster();
  }

  // A player whose connection dropped (not kicked, not gone on purpose) keeps
  // their seat for a while, so a reconnect finds it and the portraits do not
  // flicker; the GM sees them as reconnecting. After the grace they have left.
  const GRACE_MS = Math.max(200, Number(process.env.KRAKEN_GRACE_MS) || 45000);
  function linger(ws) {
    const client = clients.get(ws);
    if (!client) return;
    clients.delete(ws);
    const key = client.name.toLowerCase();
    clearTimeout(lingering.get(key)?.timer);
    const timer = setTimeout(() => {
      if (lingering.get(key)?.client !== client) return;
      lingering.delete(key);
      if (client.joined && client.role === "player" && !client.leaving) {
        addChat({ id: "table", from: "Table", text: `${client.name} has disconnected.`, at: Date.now(), kind: "story" });
      }
      broadcast({ type: "players", players: playerList() });
      sendRoster();
    }, GRACE_MS);
    lingering.set(key, { client, timer });
    broadcast({ type: "players", players: playerList() });
  }
  // A seat taken again (the same name rejoined): no longer waiting.
  function unlinger(name) {
    const key = String(name ?? "").toLowerCase();
    const held = lingering.get(key);
    if (!held) return null;
    clearTimeout(held.timer);
    lingering.delete(key);
    return held.client;
  }
  // The GM's Ban list: by name, and by the address it came from (this computer's never counts: the GM's and test players' own).
  const plainAddress = (address) => {
    const raw = String(address || "").toLowerCase();
    return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
  };
  const bannedAs = (name, address) => bans.find((ban) => (ban.name && sameName(ban.name, name)) || (ban.address && !isLoopback(address) && ban.address === plainAddress(address))) ?? null;
  function sendBans() {
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "bans", bans });
  }
  function unban(name) {
    const before = bans.length;
    for (let index = bans.length - 1; index >= 0; index--) if (sameName(bans[index].name, name)) bans.splice(index, 1);
    if (bans.length === before) return null;
    onChange("table");
    sendBans();
    return text(name, "");
  }
  // A dead connection (a laptop asleep, a network gone) is found by its missing pongs and closed.
  const HEARTBEAT_MS = Math.max(200, Number(process.env.KRAKEN_HEARTBEAT_MS) || 15000);
  const heartbeat = setInterval(() => {
    for (const ws of clients.keys()) {
      if (ws.krakenAlive === false) {
        ws.terminate();
        continue;
      }
      ws.krakenAlive = false;
      try {
        ws.ping();
      } catch {
        /* closing already */
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref?.();

  // Wrong passwords (the table's or an account's), by address: after five
  // in a row, that address waits before it may try again, longer each time.
  const misses = new Map();
  const waitFor = (address) => Math.max(0, (misses.get(address)?.until ?? 0) - Date.now());
  const missed = (address) => {
    const miss = misses.get(address) ?? { count: 0, until: 0 };
    miss.count += 1;
    if (miss.count >= 5) miss.until = Date.now() + Math.min(5 * 60_000, 15_000 * 2 ** (miss.count - 5));
    misses.set(address, miss);
    if (misses.size > 2000) misses.delete(misses.keys().next().value);
  };

  wss.on("connection", (ws, request) => {
    const rawRemote = request.socket?.remoteAddress || ws._socket?.remoteAddress || "";
    const relayed = Boolean(relaySecret) && isLoopback(rawRemote) && request.headers?.["x-kraken-relay"] === "1" && sameSecret(request.headers?.["x-kraken-relay-secret"] ?? "", relaySecret);
    const remote = relayed ? String(request.headers?.["x-kraken-relay-ip"] || "relay") : rawRemote;
    // A browser joins from this table's own page: another website's page may
    // not open a seat here. (Kraken's own app, joining from its window, is no website.)
    const origin = String(request.headers?.origin ?? "");
    if (!relayed && /^https?:/i.test(origin) && !isLoopback(remote)) {
      let host = "";
      try {
        host = new URL(origin).host;
      } catch {
        /* not an address */
      }
      if (host !== String(request.headers?.host ?? "")) {
        ws.close();
        return;
      }
    }
    const client = {
      id: crypto.randomBytes(8).toString("hex"),
      name: "",
      role: "player",
      assetToken: "",
      joined: false,
      address: plainAddress(remote),
    };
    ws.krakenAlive = true;
    ws.on("pong", () => {
      ws.krakenAlive = true;
    });
    const joinTimer = setTimeout(() => {
      if (!client.joined) ws.close();
    }, 10000);

    // Each request runs as its seat's (the modifier stack it reads, electron/modifiers.cjs).
    const onMessage = (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        if (!client.joined) ws.close();
        return;
      }
      if (!msg || typeof msg !== "object") return;
      if (client.joined) asking = { client, at: Date.now() };
      // Any request may say how its dice are thrown; the roll it makes carries that.
      if (client.joined && (msg.throw || msg.look)) {
        const look = diceLook(msg.look) ?? client.hand?.look ?? null;
        // FG's other dice sets: the GM's NPC dice, and damage dice.
        const npc = diceLook(msg.looks?.npc);
        const damage = diceLook(msg.looks?.damage);
        client.hand = { throw: diceThrow(msg.throw), look, looks: msg.looks !== undefined ? (npc || damage ? { npc, damage } : null) : client.hand?.looks ?? null, at: Date.now() };
      }

      if (!client.joined) {
        if (msg.type !== "join") {
          ws.close();
          return;
        }
        // The GM's own window (its host token, from this computer, never via relay) is never refused, and takes back its seat.
        const theHost = !relayed && typeof msg.hostToken === "string" && msg.hostToken.length > 0 && msg.hostToken === hostToken && isLoopback(rawRemote);
        // Banned (the GM's Ban): before the password, so a banned player learns nothing more.
        // The name as it will sit (cut to 24, "Player" when blank): a banned name is not let in by a longer or empty one.
        const ban = theHost ? null : bannedAs(text(msg.name, "Player").slice(0, 24), remote);
        if (ban) {
          send(ws, { type: "no", reason: "The GM has banned you from this table.", banned: true });
          ws.close();
          return;
        }
        // (The GM's own window is not made to wait for another program's wrong passwords from this computer.)
        const wait = theHost ? 0 : waitFor(remote);
        if (wait > 0) {
          send(ws, { type: "no", reason: `Too many wrong passwords: try again in ${Math.ceil(wait / 1000)} seconds.` });
          ws.close();
          return;
        }
        if (password && !sameSecret(msg.password ?? "", password)) {
          missed(remote);
          send(ws, { type: "no", reason: "Wrong password." });
          ws.close();
          return;
        }
        // The GM's window rejoining after its connection dropped (it says so: rejoin), perhaps before the host has seen it go: it takes back its seat. (A second window with the token sits as a player.)
        if (theHost && msg.rejoin === true) {
          for (const [other, seat] of [...clients]) {
            if (seat.role !== "dm") continue;
            seat.leaving = true;
            clients.delete(other);
            other.terminate();
          }
        }
        // A full table: the GM's own window still sits, and so does a name already seated (a reconnect, which takes the
        // old seat's place or is refused below as a name already at the table).
        const asked = text(msg.name, "Player").slice(0, 24);
        const reseat = [...clients.values()].some((seat) => seat.role === "player" && sameName(seat.name, asked));
        if (clients.size >= MAX_CLIENTS && !theHost && !reseat) {
          send(ws, { type: "no", reason: "This table is full." });
          ws.close();
          return;
        }
        const dmSeated = [...clients.values()].some((seat) => seat.role === "dm");
        client.role = decideRole(relayed ? "" : rawRemote, hostToken, msg.hostToken, dmSeated);
        client.name = text(msg.name, client.role === "dm" ? "DM" : "Player").slice(0, 24);
        // "@..." names are the table's own keys (the GM's settings are kept as "@gm").
        if (client.role === "player" && client.name.startsWith("@")) {
          send(ws, { type: "no", reason: "A name cannot start with @." });
          ws.close();
          return;
        }
        // Whispers go by name: a player never sits as "GM" (or another name the table keeps), nor as the seated GM
        // (the GM's own second window, with the host token, may).
        if (client.role === "player" && !theHost && (RESERVED_NAMES.has(client.name.toLowerCase()) || [...clients.values()].some((seat) => seat.role === "dm" && sameName(seat.name, client.name)))) {
          send(ws, { type: "no", reason: `"${client.name}" is the GM's or the table's name: choose another.` });
          ws.close();
          return;
        }
        // A player's account (accounts.cjs): a name with one needs its password,
        // or the token this browser kept; a new name with a password makes one.
        // A name already at the table cannot sit twice.
        let replaced = false;
        if (client.role === "player") {
          const refuse = (reason, extra = {}) => {
            send(ws, { type: "no", reason, ...extra });
            ws.close();
          };
          // (retry: a reconnecting player's old connection may not have been seen to drop yet.)
          if (!accounts?.has(client.name) && [...clients.values()].some((seat) => seat.role === "player" && sameName(seat.name, client.name))) return refuse(`Someone named ${client.name} is already at the table.`, { retry: true });
          // A damaged accounts file: any name might be one with a password, so no player sits until the GM fixes it.
          if (accounts?.damaged?.()) return refuse("The table cannot check players' accounts right now. Ask the GM to look at the Players window.");
          const account = msg.account && typeof msg.account === "object" ? msg.account : {};
          const accountPassword = typeof account.password === "string" ? account.password : "";
          const accountToken = typeof account.token === "string" ? account.token.slice(0, 100) : "";
          if (accounts?.has(client.name)) {
            let signed = null;
            try {
              signed = accounts.signIn(client.name, { password: accountPassword, token: accountToken });
            } catch (error) {
              return refuse(error instanceof Error ? error.message : "Signing in failed.");
            }
            if (!signed && accountPassword) missed(remote);
            if (signed) misses.delete(remote);
            if (!signed)
              return refuse(
                accountPassword
                  ? `Wrong password for ${accounts.nameOf(client.name)}. If you forgot it, the GM can set a new one (Players window).`
                  : `${accounts.nameOf(client.name)} has an account: enter its password.`,
                { account: "password" },
              );
            client.name = signed.name;
            client.accountToken = signed.token;
            // Signed in again (a reload, another device): this seat takes the place of the old one.
            for (const [other, seat] of [...clients]) {
              if (seat.role !== "player" || !sameName(seat.name, client.name)) continue;
              replaced = true;
              seat.leaving = true;
              send(other, { type: "kicked", reason: `${client.name} signed in somewhere else.` });
              other.close();
              removeClient(other);
            }
          } else if (accounts && accountPassword) {
            try {
              const made = accounts.create(client.name, accountPassword);
              client.name = made.name;
              client.accountToken = made.token;
            } catch (error) {
              return refuse(error.message, { account: "new" });
            }
          }
        }
        // A seat kept for this player after their connection dropped: theirs again (as /afk and a raised hand were).
        const kept = client.role === "player" ? unlinger(client.name) : null;
        if (kept) {
          client.afk = kept.afk;
          client.handUp = kept.handUp;
        }
        client.assetToken = crypto.randomBytes(18).toString("hex");
        client.joined = true;
        clearTimeout(joinTimer);
        // Announce a newly connected player in chat (skip silent reconnects within grace or same-account seat takeovers).
        if (client.role === "player" && !kept && !replaced) {
          addChat({ id: "table", from: "Table", text: `${client.name} has connected.`, at: Date.now(), kind: "story" });
        }
        if (msg.mapProtocol === 1) client.mapStream = createMapStream();
        clients.set(ws, client);
        // Their explored areas (and the rest of the map) follow the welcome.
        sendMaps();
        send(ws, {
          type: "ok",
          ruleset,
          ...(Array.isArray(msg.checkUses) ? { confirmedUses: itemReceipts.confirmed(client, msg.checkUses) } : {}),
          // The games the GM's packs define (shared/packgame): a seat makes their manifests from these.
          games: packGamesNow(),
          you: { id: client.id, name: client.name, role: client.role, assetToken: client.assetToken, ...(client.accountToken ? { accountToken: client.accountToken } : {}), account: Boolean(accounts?.has(client.name)) },
          players: playerList(),
          map: hiddenFor(client) ? emptyView() : map.viewFor(seatOf(client), client.assetToken),
          combat: combatFor(client),
          calendar: calendar.view(seatOf(client)),
          clocks: clocks.view(seatOf(client)),
          theater: theater.viewFor(seatOf(client)),
          chat: forPlayer(client, chatFor(client)),
          options: optionsOut(),
          torches: torchListFor(client),
          soundscape: audio.soundscape(),
          books: shelfView(client),
          quickSlots: slotsFor(client),
          modifiers: modifiers.view(clearKey(client)),
          prefs: prefs.get(prefsKey(client)),
          ...(client.role === "dm" ? { bookSounds: Object.fromEntries(bookSounds), sceneSound: audio.sceneSoundView() } : {}),
          records: records.list({ seat: seatOf(client) }).map((record) => recordFor(record, seatOf(client))),
          scene: client.role === "player" ? sceneFor(client) : null,
          roster: rosterView(client.role !== "dm"),
          ...(client.role === "dm" ? { bans } : {}),
        });
        broadcast({ type: "players", players: playerList() }, ws);
        if (client.role === "player") sendRoster(ws);
        party
          .partyView(agentHandle, client.role === "dm" ? null : PLAYER_VIEW)
          .then((view) => send(ws, { type: "party", party: view }))
          .catch(() => undefined);
        return;
      }

      // A dropped frame or reconnect must never leave a stale player view.
      if (msg.type === "map-resync") {
        if (client.mapStream) {
          client.mapStream.reset();
          sendMaps(ws);
        }
        return;
      }

      // The GM has paused the game: a player's moves and rolls wait (chat goes on).
      if (getOptions().paused && client.role !== "dm" && PAUSE_HOLDS.has(msg.type)) {
        const reason = "The GM has paused the game.";
        if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, error: reason });
        send(ws, { type: "notice", text: reason });
        if (msg.type.startsWith("token-")) sendMaps();
        return;
      }

      // The GM shares a book with the players, or stops; shows them a picture
      // (it opens as a tab on their screens), or takes it back.
      // The GM's change to a book page (unlocked and edited), or back to the book's own.
      // The GM's change to a book's contents (pages added, renamed, moved, taken out), or back to the book's own.
      if (msg.type === "book-contents") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM changes the books." });
          return;
        }
        try {
          const done = setBookContents(msg);
          if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: true, ...done });
        } catch (error) {
          const reason = error instanceof Error ? error.message : "Could not change those contents.";
          send(ws, { type: "error", reason });
          if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, error: reason });
        }
        return;
      }
      if (msg.type === "book-page") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM changes the books." });
          return;
        }
        try {
          const done = setBookPage(msg);
          if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: true, ...done });
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change that page." });
          if (typeof msg.req === "number") send(ws, { type: "op-result", req: msg.req, ok: false, error: error instanceof Error ? error.message : "Could not change that page." });
        }
        return;
      }
      if (msg.type === "book-sound") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM keeps sounds in the books." });
          return;
        }
        try {
          setBookSound(msg);
        } catch (error) {
          send(ws, { type: "error", reason: error.message });
        }
        return;
      }

      // The GM's module sets (the Modules window's Sets).
      if (msg.type === "module-set") {
        if (client.role !== "dm") return send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: "That is the GM's." });
        moduleSet(msg)
          .then((result) => send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: "", result }))
          .catch((error) => send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }
      if (msg.type === "book-activate" || msg.type === "book-share" || msg.type === "image-share" || msg.type === "image-unshare") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM shares books and pictures." });
          return;
        }
        try {
          if (msg.type === "book-activate") activateBook(msg.book, msg.active !== false).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
          else if (msg.type === "book-share") shareBook(msg.book, msg.shared !== false).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
          else if (msg.type === "image-share") showImage(msg.book, msg.file, msg.name, msg.to);
          else hideImage(msg.id);
        } catch (error) {
          send(ws, { type: "error", reason: error.message });
        }
        return;
      }

      // A browser signs out of its account: its token is forgotten.
      if (msg.type === "sign-out") {
        if (accounts && client.role === "player") accounts.signOut(client.name, typeof msg.token === "string" ? msg.token : "");
        return;
      }

      // The GM's account controls (the Players window): list, make one for a
      // player, set a new password, remove one.
      if (msg.type === "accounts") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM manages accounts." });
          return;
        }
        try {
          send(ws, { type: "accounts", ...accountAction(msg), req: msg.req });
        } catch (error) {
          send(ws, { type: "accounts", error: error.message, accounts: accounts?.list() ?? [], req: msg.req });
        }
        return;
      }

      // FG's Character Selection: the GM gives/releases/keeps any character; a player may release their own back to the table.
      if (msg.type === "character-owner") {
        try {
          if (client.role !== "dm") {
            const target = records.get(text(msg.id, ""));
            const ownRelease = msg.action === "release" && target && target.type === "character" && target.owner && target.owner === client.name;
            if (!ownRelease) throw new Error("Only the GM gives, releases or keeps a character.");
          }
          const record = characterOwner(msg.id, msg.action, msg.player);
          send(ws, { type: "op-result", req: msg.req, ok: true, id: record.id });
        } catch (error) {
          send(ws, { type: "op-result", req: msg.req, ok: false, error: error.message });
        }
        return;
      }
      if (msg.type === "take-character") {
        try {
          const record = takeCharacter(client, msg.id);
          send(ws, { type: "op-result", req: msg.req, ok: true, id: record.id });
        } catch (error) {
          send(ws, { type: "op-result", req: msg.req, ok: false, error: error.message });
        }
        return;
      }

      // FG's read-aloud: the GM reads an adventure's boxed text to the table: to
      // chat, and over the map for everyone as a speech bubble.
      if (msg.type === "read-aloud") {
        if (client.role !== "dm") return send(ws, { type: "error", reason: "Only the GM reads aloud." });
        readAloud(text(msg.text, ""), text(msg.title, ""), client);
        return;
      }
      // Theater of the Mind / Scene Stage controls (GM only): manage reusable Acts, go live/stop, toggle cast, settings.
      if (msg.type === "theater") {
        if (client.role !== "dm") return send(ws, { type: "error", reason: "Only the GM directs the Stage." });
        try {
          applyTheaterAction(msg);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not update Stage." });
        }
        return;
      }
      // GM test preview for Combat Map VFX across the active map.
      if (msg.type === "combat-vfx-test") {
        if (client.role !== "dm") return;
        const currentScene = map.scene?.();
        if (!currentScene) return;
        const vfx = msg.vfx && typeof msg.vfx === "object" ? { ...msg.vfx, sceneId: currentScene.id, at: Date.now() } : null;
        if (vfx) emitCombatVfx(vfx);
        return;
      }

      // The calendar: the GM sets the date and time (or moves them on); anyone writes notes on a day.
      if (msg.type === "calendar") {
        try {
          const seat = seatOf(client);
          if (msg.action === "set") calendar.set(msg.patch ?? {}, seat);
          else if (msg.action === "advance") calendar.advance({ days: msg.days, hours: msg.hours, minutes: msg.minutes }, seat);
          else if (msg.action === "note-add") calendar.addNote({ year: msg.year, day: msg.day, text: msg.text, shown: msg.shown }, seat, client.role === "dm" ? null : tokenColorOf(client.name));
          else if (msg.action === "note-update") calendar.updateNote(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "note-remove") calendar.removeNote(String(msg.id ?? ""), seat);
          else if (msg.action === "holiday-add") calendar.addHoliday({ name: msg.name, month: msg.month, monthName: msg.monthName, day: msg.day, days: msg.days }, seat);
          else if (msg.action === "holiday-remove") calendar.removeHoliday(String(msg.id ?? ""), seat);
          else if (msg.action === "say") {
            // Today's date and time, said in chat (FG's calendar chat buttons).
            addChat({ id: client.id, from: client.role === "dm" ? "Calendar" : client.name, text: `[DATE] ${calendar.view(seat).today}`, at: Date.now() });
          } else throw new Error("set, advance, note-add, note-update, note-remove, holiday-add, holiday-remove or say?");
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "The calendar could not change." });
        }
        return;
      }

      // Progress clocks: the GM adds, ticks, changes and removes them, and sets the Score panel (position, effect, plan).
      if (msg.type === "clocks") {
        try {
          const seat = seatOf(client);
          if (seat.role !== "dm") throw new Error("Only the GM changes the clocks.");
          if (msg.action === "add") clocks.add(msg.clock ?? {}, seat);
          else if (msg.action === "tick") clocks.tick(String(msg.id ?? ""), Number(msg.amount) || 1, seat, { by: "Clocks" });
          else if (msg.action === "update") clocks.update(String(msg.id ?? ""), msg.patch ?? {}, seat);
          else if (msg.action === "remove") clocks.remove(String(msg.id ?? ""), seat);
          else if (msg.action === "clear") clocks.clear(seat);
          else if (msg.action === "score") clocks.setScore(msg.patch ?? {}, seat);
          else throw new Error("add, tick, update, remove, clear or score?");
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "The clocks could not change." });
        }
        return;
      }

      // Forged in the Dark: a scoundrel's rolls and sheet actions (id), or the crew's and the Score panel's (no id).
      if (msg.type === "forged") {
        const forged = require("./forged.cjs");
        const seat = seatOf(client);
        const args = msg.args && typeof msg.args === "object" ? msg.args : {};
        const fail = (error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        if (msg.id) {
          const record = records.get(String(msg.id), seat);
          if (!record || !forged.isForged(record) || (client.role !== "dm" && record.owner !== client.name)) {
            send(ws, { type: "error", reason: "That is not your scoundrel." });
            return;
          }
          forged.actionForged(agentHandle, record, String(msg.action ?? ""), args, seat, client.role === "dm" ? record.name : client.name).catch(fail);
        } else forged.crewAction(agentHandle, String(msg.action ?? ""), args, seat, client.role === "dm" ? "GM" : client.name).catch(fail);
        return;
      }

      // A person's own settings (their colour, dice, how dice show), kept for them
      // by name; every browser they sit at gets them.
      if (msg.type === "prefs") {
        try {
          const before = prefs.get(prefsKey(client)).color;
          const next = prefs.set(prefsKey(client), msg.patch);
          for (const [other, seat] of clients) if (prefsKey(seat) === prefsKey(client)) send(other, { type: "prefs", prefs: next });
          // A new colour: everyone sees their tokens ringed in it.
          if (next.color !== before) sendMaps();
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Your settings could not be kept." });
        }
        return;
      }

      // A seat's quick slots, set (each seat its own).
      if (msg.type === "quickslots") {
        const slots = cleanSlots(msg.slots);
        quickSlots.set(clearKey(client), slots);
        for (const [other, seat] of clients) if (clearKey(seat) === clearKey(client)) send(other, { type: "quickslots", slots });
        onChange("table");
        return;
      }

      // The seat's modifier stack (FG's modifier box and keys): add, remove, set, clear, key.
      if (msg.type === "modifiers") {
        try {
          modifiers.act(clearKey(client), { action: msg.action, value: msg.value, label: msg.label, index: msg.index, key: msg.key, on: msg.on, keys: msg.keys, mode: msg.mode });
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "The modifier box could not change." });
        }
        return;
      }

      if (msg.type === "chat-clear") {
        chatCleared.set(clearKey(client), Date.now());
        onChange("table");
        return;
      }

      if (msg.type === "chat") {
        // A link on the line (anything dropped into the chat's entry), and the GM's Share: the record's own text (FG's share).
        const link = cleanSlot(msg.link);
        const share = link && msg.share && client.role === "dm" ? sharedText(link) : null;
        const line = text(msg.text, "").slice(0, 500) || (link ? link.label : "");
        if (!line) return;
        const kind = CHAT_KINDS.has(msg.kind) ? msg.kind : "say";
        // The GM's alone: story text, and speaking as someone else (/id, /gmid).
        if (kind === "story" && client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM tells the story (/story)." });
          return;
        }
        const as = client.role === "dm" ? text(msg.as, "").slice(0, 24) : speaksAs(client, msg.as);
        const to = Array.isArray(msg.to) ? msg.to.map((name) => text(name, "").slice(0, 24)).filter(Boolean).slice(0, 12) : null;
        // Spoken in a language (FG's chat language): a player only in one their character knows.
        const lang = ["say", "mood"].includes(kind) ? text(msg.lang, "").slice(0, 40) : "";
        if (lang && client.role !== "dm") {
          const own = records.list({ type: "character", owner: client.name }).find((record) => record.name === as);
          if (!own || !languages.knows(own.data, lang)) {
            send(ws, { type: "error", reason: `${as || "You"} does not speak ${lang}.` });
            return;
          }
        }
        addChat({
          id: client.id,
          from: as || client.name,
          text: line,
          at: Date.now(),
          ...(kind !== "say" ? { kind } : {}),
          ...(kind === "mood" ? { mood: text(msg.mood, "").slice(0, 24) } : {}),
          ...(to && to.length ? { to } : {}),
          ...(link ? { link } : {}),
          ...(share ? { share } : {}),
          ...(lang ? { lang, understood: understoodBy(lang) } : {}),
        });
        return;
      }

      if (msg.type === "table-options") {
        if (client.role !== "dm") return;
        try {
          setOptions(msg.options);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
        }
        return;
      }

      if (msg.type === "torch-action") {
        if (client.role !== "dm") return;
        torchAction(msg.tokenId, msg.action);
        return;
      }

      if (msg.type === "roll") {
        // The tray's and /roll's: a plain roll for the modifier box, whatever its label says.
        const PLAIN = { modKind: "roll" };
        // FG's manual entry (the roller's own setting): the faces their own dice showed, rolled as given; marked.
        const manual = manualOf(msg, client);
        if (manual.length && !msg.tower && /\d*d(\d|F|%)/i.test(String(msg.formula ?? ""))) {
          // The person's own faces, first in line: anything queued before is dropped.
          dice.clearForced?.();
          dice.force(manual);
          msg.label = `${text(msg.label, "")} [MANUAL]`.trim();
        }
        try {
          // The dice tower, as FG's: the GM's roll, marked [TOWER]. Its roller sees
          // what went in (FG's line with the dice, no result) unless the GM
          // lets them see the result too; the rest of the table sees nothing.
          if (msg.tower) {
            const label = `[TOWER] ${text(msg.label, "")}`.trim();
            const reveal = client.role !== "dm" && getOptions().towerReveal;
            const roll = rollDice(msg.formula, label, client.name, client.id, msg.tag, reveal ? client.name : true, PLAIN);
            if (client.role !== "dm" && !reveal) {
              send(ws, { type: "chat", id: client.id, from: client.name, text: `${label} [${roll.formula}]`, at: Date.now(), tower: true });
            }
          } else if (msg.mode === "blind") {
            // Foundry's /blindroll: the GM sees it, the roller sees only that it was rolled.
            const roll = rollDice(msg.formula, `[BLIND] ${text(msg.label, "")}`.trim(), client.name, client.id, msg.tag, true, PLAIN);
            if (client.role !== "dm") send(ws, { type: "chat", id: client.id, from: client.name, text: `[BLIND] ${text(msg.label, "")} [${roll.formula}]`.replace(/\s+/g, " "), at: Date.now(), tower: true });
          } else if (msg.mode === "gm") {
            // Foundry's /gmroll: the GM and the roller.
            rollDice(msg.formula, msg.label, client.name, client.id, msg.tag, client.role === "dm" ? true : client.name, PLAIN);
          } else if (msg.mode === "self") {
            // Foundry's /selfroll: the roller alone.
            const result = actRoll(msg.formula, "roll", text(msg.label, ""));
            addChat({ id: client.id, from: client.name, text: "", roll: { ...result, label: text(msg.label, "").slice(0, 160) }, at: Date.now(), self: true });
          } else rollDice(msg.formula, msg.label, client.role === "dm" ? (msg.as ? text(msg.as, "").slice(0, 24) : client.name) : speaksAs(client, msg.as) || client.name, client.id, msg.tag, client.role === "dm" && getOptions().revealGmRolls === false, PLAIN);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." });
        } finally {
          // Faces given and not used (a formula with fewer dice) never reach the next roll.
          if (manual.length) dice.clearForced?.();
        }
        return;
      }

      // The creation wizard's finished character: the host builds it from the
      // spec with the campaign's books. A player's character is theirs.
      if (msg.type === "build-character") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const seat = client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name };
        const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
        characters.build(agentHandle, msg.spec ?? {}, owner, seat)
          .then(({ rules, built, spec }) => {
            if (!built.record) throw new Error(built.report?.problems?.join("; ") || "Could not build that character.");
            const announcement = rules.announce?.(built, spec);
            if (announcement) addChat({ id: client.id, from: client.name, text: announcement, at: Date.now() });
            answer({ ok: true, id: built.record.id, problems: built.problems });
          })
          .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not build that character." }));
        return;
      }

      // A character file from another table. A player's import is theirs;
      // the GM's is for the player named (or the GM's own).
      if (msg.type === "character-import") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
        // A player's file is held to 4 MB (a big FG character with all its notes is well under 1 MB); the GM's is not.
        if (client.role !== "dm" && String(msg.text ?? "").length > 4 * 1024 * 1024) {
          answer({ ok: false, error: "That character file is too big to import (4 MB at most)." });
          return;
        }
        const source = ["auto", "fg", "foundry", "kraken", "roll20"].includes(text(msg.source, "auto")) ? text(msg.source, "auto") : "auto";
        importCharacter(agentHandle, msg.text, { owner, source, seat: client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, builtFor: client.name } })
          .then(({ record: imported, format, report }) => {
            const record = worldbuilding.adoptImported(agentHandle, imported);
            addChat({ id: client.id, from: client.name, text: `Imported ${record.name}${client.role === "dm" ? "" : `, level ${Number(record.data?.level) || 0}`} (${format === "fg" ? "Fantasy Grounds XML" : format === "foundry" ? "Foundry VTT" : format === "roll20" ? "Roll20" : format === "kraken" ? "Maelstrom" : "a file"}).`, at: Date.now() });
            answer({ ok: true, id: record.id, format, report });
          })
          .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not import that character." }));
        return;
      }

      // Level up from a sheet: the owner or the GM.
      // FG's "GM is typing": the GM's entry has words in it (on) or not; the players are told (it lapses by itself).
      if (msg.type === "typing") {
        if (client.role !== "dm") return;
        for (const [ws, other] of clients) if (other.role !== "dm") send(ws, { type: "typing", on: Boolean(msg.on) });
        return;
      }

      if (msg.type === "level-up") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot level up that character." });
          return;
        }
        if (worldbuilding.isWb(record)) {
          send(ws, { type: "error", reason: "A Worldbuilding character has no levels: change its fields instead." });
          return;
        }
        const choices = msg.choices && typeof msg.choices === "object" ? { hp: msg.choices.hp === "average" ? "average" : "roll", subclass: text(msg.choices.subclass, "").slice(0, 120), asi: msg.choices.asi && typeof msg.choices.asi === "object" ? msg.choices.asi : {}, feat: text(msg.choices.feat, "").slice(0, 120), expertise: Array.isArray(msg.choices.expertise) ? msg.choices.expertise.slice(0, 4).map((key) => text(key, "").slice(0, 40)) : [], spells: Array.isArray(msg.choices.spells) ? msg.choices.spells.slice(0, 12).map((name) => text(name, "").slice(0, 120)) : [] } : {};
        levelUp(agentHandle, record, msg.package, client.role === "dm" ? record.name : client.name, choices).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not level up." }),
        );
        return;
      }

      // Fate: a character's rolls, invokes, compels, fate points, stress and
      // consequences, milestones (id: the character); or the table's own (no
      // id): the scene's aspects, the GM's pool, the conflict's kind.
      if (msg.type === "fate") {
        const fate = require("./fate.cjs");
        const args = msg.args && typeof msg.args === "object" ? msg.args : {};
        const fail = (error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        if (!fate.isFateRuleset(ruleset)) {
          send(ws, { type: "error", reason: "This campaign does not play Fate." });
          return;
        }
        if (!msg.id) {
          fate.tableFate(agentHandle, String(msg.action ?? ""), args, seatOf(client), client.role === "dm" ? "GM" : client.name).catch(fail);
          return;
        }
        const record = records.get(String(msg.id), seatOf(client));
        if (!record || !fate.isFate(record) || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "That is not your Fate character." });
          return;
        }
        fate.actionFate(agentHandle, record, String(msg.action ?? ""), args, seatOf(client), client.role === "dm" ? record.name : client.name).catch(fail);
        return;
      }

      // Ironsworn and Starforged: moves, burning momentum, choices, progress tracks,
      // assets, the oracles, Delve's sites and the tracker's foes (electron/ironsworn.cjs).
      if (msg.type === "ironsworn") {
        const iron = require("./ironsworn.cjs");
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const action = String(msg.action ?? "");
        const args = msg.args && typeof msg.args === "object" ? msg.args : {};
        let run;
        if (iron.TABLE_ACTIONS.has(action)) run = iron.tableIronsworn(agentHandle, action, args, seatOf(client), client.role === "dm" && !["oracle", "site"].includes(action) ? "Combat" : client.name);
        else {
          const record = records.get(String(msg.id ?? ""), seatOf(client));
          if (!record || !iron.isIronsworn(record) || (client.role !== "dm" && record.owner !== client.name)) {
            answer({ ok: false, error: "That is not your Ironsworn character." });
            return;
          }
          run = iron.actionIronsworn(agentHandle, record, action, args, seatOf(client), client.role === "dm" ? record.name : client.name);
        }
        run
          .then((result) => answer({ ok: true, id: String(msg.id ?? ""), result: result && typeof result === "object" && "record" in result ? { ...result, record: undefined } : result }))
          .catch((error) => {
            answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." });
            send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
          });
        return;
      }

      // Bookkeeping (electron/bookkeeping.cjs): a character's ammunition picked up, an item used
      // (on whom: to), a ration eaten, skins filled, a pack opened, an item put in a container, the
      // GM's exhaustion; and the rests (rest: a character's, or the GM's whole party). Answered as an op.
      if (msg.type === "bookkeeping" || msg.type === "rest") {
        const seat = seatOf(client);
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: String(msg.id ?? ""), ...(ok ? { result } : { error }) });
        let confirmUse;
        if (msg.type === "bookkeeping" && msg.action === "use" && msg.receipt !== undefined) {
          confirmUse = itemReceipts.start(client, msg.receipt);
          if (!confirmUse) return reply(false, null, "Invalid or repeated item use. Check Supplies before trying again.");
        }
        const args = msg.args && typeof msg.args === "object" ? msg.args : {};
        const run = async () => {
          const api = bookkeeping();
          await api.ready;
          if (msg.type === "rest") return api.rest({ id: msg.id ? String(msg.id) : undefined, party: Boolean(args.party), kind: String(args.kind ?? msg.action ?? "long"), hitDice: args.hitDice === undefined ? undefined : Number(args.hitDice) }, seat);
          const record = records.get(String(msg.id ?? ""), seat);
          if (!record || record.type !== "character") throw new Error("No such character.");
          return api.act(record, String(msg.action ?? ""), args, seat);
        };
        run()
          .then((result) => {
            confirmUse?.();
            syncTorches(false);
            reply(true, result);
          })
          .catch((error) => {
            reply(false, null, error instanceof Error ? error.message : "Could not do that.");
            send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
          });
        return;
      }

      // Cairn: what a character does outside the fight (rest, Fatigue, spells, Scars, Growth).
      if (msg.type === "cairn") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || !require("./cairn.cjs").isCairn(record) || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "That is not your Cairn character." });
          return;
        }
        require("./cairn.cjs")
          .actionCairn(agentHandle, record, String(msg.action ?? ""), msg.args && typeof msg.args === "object" ? msg.args : {}, seatOf(client), client.role === "dm" ? record.name : client.name)
          .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // Apeira Astra: experience spent on a skill or a characteristic.
      if (msg.type === "character-improve") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot improve that character." });
          return;
        }
        require("./astra.cjs")
          .improveAstra(agentHandle, record, { skill: msg.skill ? String(msg.skill) : "", attribute: msg.attribute ? String(msg.attribute) : "" }, seatOf(client), client.role === "dm" ? record.name : client.name)
          .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not improve." }));
        return;
      }

      // Apeira Astra: a Mark awarded (the GM), a trick learned with it (the player), or a correction (the GM).
      if (msg.type === "character-mark") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot change that character's Marks." });
          return;
        }
        require("./astra.cjs")
          .markAstra(agentHandle, record, { action: String(msg.action ?? ""), trick: String(msg.trick ?? "") }, seatOf(client), client.role === "dm" ? record.name : client.name)
          .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change the Marks." }));
        return;
      }

      // FG's Library of an adventure module (the GM's): NPCs, encounters, parcels, tables.
      if (msg.type === "library") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "The Library is the GM's." });
          return;
        }
        const library = require("./library.cjs");
        (async () => {
          const moduleName = String(msg.module ?? "");
          // Only an active book's lists and records.
          requireActiveBook(msg.action === "list" ? moduleName : bookOfPath(msg.path) || moduleName);
          // Its module converted first, off this thread (once).
          await prepareModule(library.resolved(moduleName));
          if (msg.action === "list") send(ws, { type: "library", module: moduleName, kind: msg.kind, items: library.list(moduleName, String(msg.kind ?? ""), String(msg.search ?? "")) });
          else if (msg.action === "npc") await combat.add({ recordId: library.ensureNpc(agentHandle, String(msg.path)).id, count: msg.count }, seatOf(client));
          else if (msg.action === "battle") await library.addBattle(agentHandle, String(msg.path), { place: msg.place !== false });
          else if (msg.action === "parcel") library.giveParcel(agentHandle, String(msg.path), party);
          else if (msg.action === "table") library.rollTable(agentHandle, String(msg.path), client.name);
          else if (msg.action === "story") send(ws, { type: "library", module: moduleName, kind: `story:${msg.path}`, items: [library.storyEntry(String(msg.path))] });
          else throw new Error("What should the Library do?");
        })().catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "The Library could not do that." }));
        return;
      }

      // Dual class or reclass at a level up: the owner or the GM.
      if (msg.type === "class-change") {
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot change that character's class." });
          return;
        }
        if (worldbuilding.isWb(record)) {
          send(ws, { type: "error", reason: "A Worldbuilding character has no classes: change its fields instead." });
          return;
        }
        changeClass(agentHandle, record, String(msg.mode), String(msg.className ?? ""), client.role === "dm" ? record.name : client.name).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change the class." }),
        );
        return;
      }

      // A record dropped on a character sheet (FG's sheet drop): a race or
      // class, a spell, an item. The owner or the GM, with a record this seat sees.
      if (msg.type === "character-drop") {
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        const source = records.get(String(msg.recordId ?? ""), seatOf(client));
        if (!record || record.type !== "character" || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot change that character." });
          return;
        }
        // A treasure parcel dropped on a sheet (FG's, the GM's): its items into the gear, its coins into the purse.
        if (source?.type === "treasureparcel" || source?.type === "treasureparcels") {
          if (client.role !== "dm") {
            send(ws, { type: "error", reason: "The GM hands out parcels." });
            return;
          }
          require("./content.cjs")
            .parcelAction(agentHandle, { action: "character", id: source.id, character: record.id }, "GM")
            .catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not give the parcel." }));
          return;
        }
        (worldbuilding.isWb(record) ? worldbuilding.dropWb(agentHandle, record, source, client.name) : dropOnCharacter(agentHandle, record, source, client.name)).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "That does not go on the sheet." }),
        );
        return;
      }

      // A SIEGE check from a sheet: the owner or the GM rolls it.
      // The character sheet: fields typed on it, then every number worked out again.
      // Starships (the 2d6 games): the GM makes one from a design; its sheet's
      // edits (a player takes a station with their own character).
      if (msg.type === "starship") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const ships = require("./starships.cjs");
        const work =
          msg.action === "create"
            ? ships.createShip(agentHandle, { name: text(msg.name, ""), design: text(msg.design, "Free Trader"), visibility: msg.visibility === "gm" ? "gm" : "all" }, seatOf(client))
            : (async () => {
                const record = records.get(String(msg.id ?? ""), seatOf(client));
                if (!record || record.type !== "starship") throw new Error("No such ship.");
                return ships.editShip(agentHandle, record, msg.changes, seatOf(client));
              })();
        work.then((record) => answer({ ok: true, id: record.id })).catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // Traveller's character wizard (the GM's KrakenCharWizardMGT2): a player's Traveller made term by term, the host's dice rolling.
      if (msg.type === "mgt2-life") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const owner = client.role === "dm" ? text(msg.owner, "").slice(0, 24) : client.name;
        require("./mgt2.cjs")
          .lifeAction(agentHandle, owner, { action: text(msg.action, "view"), name: text(msg.name, ""), fn: text(msg.fn, ""), args: Array.isArray(msg.args) ? msg.args.slice(0, 4) : [], build: msg.build && typeof msg.build === "object" ? msg.build : undefined }, client.role === "dm" ? seatOf(client) : { role: "dm", name: client.name, player: true, builtFor: client.name })
          .then((result) => answer({ ok: true, id: result.id ?? "", life: result.life ?? null, problems: result.problems ?? [] }))
          .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // A Race, Background or Class dropped on a 5E sheet, with the choices its dialog made (or plan: what it asks).
      // The owner or the GM, with a record this seat sees; answered as an op so the dialog shows a refusal.
      if (msg.type === "character-apply") {
        const answer = (body) => send(ws, { type: "op-result", req: msg.req ?? null, ...body });
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        const source = records.get(String(msg.recordId ?? ""), seatOf(client));
        const dnd5e = require("./dnd5e.cjs");
        if (!record || record.type !== "character" || !dnd5e.is5e(record) || (client.role !== "dm" && record.owner !== client.name)) {
          answer({ ok: false, error: "You cannot change that character." });
          return;
        }
        dnd5e
          .apply5e(agentHandle, record, source, { choices: msg.choices, plan: msg.plan === true }, seatOf(client), client.role === "dm" ? record.name : client.name)
          .then((result) => answer({ ok: true, id: record.id, result: result.plan ?? { summary: result.summary } }))
          .catch((error) => answer({ ok: false, error: error instanceof Error ? error.message : "Could not apply that." }));
        return;
      }

      if (msg.type === "character-edit") {
        const record = records.get(String(msg.id ?? ""), seatOf(client));
        if (!record || record.type !== "character") {
          send(ws, { type: "error", reason: "No such character." });
          return;
        }
        editCharacter(agentHandle, record, msg.changes, seatOf(client)).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not change that." }));
        return;
      }

      if (msg.type === "siege-check") {
        const record = records.get(msg.id, seatOf(client));
        if (!record || (client.role !== "dm" && record.owner !== client.name)) {
          send(ws, { type: "error", reason: "You cannot roll for that character." });
          return;
        }
        // A Worldbuilding character's number field: d20 + it, or the field's own formula.
        if (worldbuilding.isWb(record)) {
          withManual(msg, () => worldbuilding.rollWb(agentHandle, record, { field: msg.attribute, bonus: msg.bonus, dc: msg.dc, label: msg.label }, client.role === "dm" ? record.name : client.name), client).catch((error) =>
            send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }),
          );
          return;
        }
        withManual(msg, () => siegeCheck(agentHandle, record, { attribute: msg.attribute, cl: msg.cl, bonus: msg.bonus, label: msg.label, addLevel: typeof msg.addLevel === "boolean" ? msg.addLevel : undefined, ...(["check", "save", "skill", "morale", ...(require("../shared/rulesets/registry.mjs").rulesetOfRecord(record.data?.ruleset).rollKinds ?? [])].includes(msg.kind) ? { kind: msg.kind, skill: text(msg.skill, ""), dc: typeof msg.dc === "string" && !msg.dc.trim() ? undefined : num(msg.dc, undefined), advantage: ["advantage", "disadvantage", "boon", "bane"].includes(msg.advantage) ? msg.advantage : "" } : {}) }, client.role === "dm" ? record.name : client.name), client).catch((error) =>
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }),
        );
        return;
      }

      // The campaign's content (electron/content.cjs): copies, story, random tables, identifying
      // items, encounters, parcels, quests. The GM's, but for a table roll; answered as an op.
      if (["record-copy", "record-revert", "story", "table-roll", "identify", "encounter", "parcel", "quest", "npc-import", "item-forge", "race-import", "item-import", "module-export", "foundry-import"].includes(msg.type)) {
        const seat = seatOf(client);
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: result?.id ?? "", ...(ok ? { result } : { error }) });
        require("./content.cjs")
          .message(agentHandle, msg, { seat, from: client.role === "dm" ? "GM" : client.name, readBook: agentHandle.readBookRecord })
          .then((result) => reply(true, result))
          .catch((error) => reply(false, null, error instanceof Error ? error.message : "Could not do that."));
        return;
      }

      // Record changes from a client: { op: create | update | delete, ... }.
      // The answer carries req back so the client can match it.
      if (msg.type === "op") {
        const seat = seatOf(client);
        try {
          if (seat?.role !== "dm") playerOp(msg, records, ruleset, agentHandle);
          let record;
          if (msg.op === "create" && msg.blank === true && msg.input?.type === "character") record = characters.createBlank(agentHandle, msg.input.name, seat);
          else if (msg.op === "create") record = records.create(msg.input, seat);
          else if (msg.op === "update") record = records.update(msg.id, msg.patch, seat, { replace: msg.replace === true });
          else if (msg.op === "delete") record = records.remove(msg.id, seat);
          else throw new Error("Unknown change.");
          send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: record.id });
        } catch (error) {
          send(ws, { type: "op-result", req: msg.req ?? null, ok: false, error: error instanceof Error ? error.message : "Not allowed." });
        }
        return;
      }

      // Sounds, the GM's: a one-shot or effect for everyone (a folder plays one of
      // its sounds at random), the ambience loops, the music, and the chat's triggers.
      if (["sound-play", "sound-stop", "ambience", "music", "sound-triggers", "scene-sound"].includes(msg.type)) {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM plays sounds for the table." });
          return;
        }
        try {
          if (msg.type === "sound-play") audio.playSound(msg.id, msg.volume);
          else if (msg.type === "sound-stop") broadcast({ type: "sound-stop", ...(typeof msg.id === "string" && msg.id ? { id: msg.id.slice(0, 300) } : {}) });
          else if (msg.type === "ambience") audio.ambience(msg.action, msg.id, msg.volume);
          else if (msg.type === "scene-sound") audio.sceneSound(String(msg.action ?? "view"));
          else if (msg.type === "music") audio.music(msg.action, msg.id, msg);
          // A sound pack's own trigger switched on or off (the Chat triggers tab), else the GM's whole list.
          else if (msg.pack && typeof msg.pack === "object") setPackTrigger(msg.pack.id, msg.pack.enabled);
          else setTriggers(msg.triggers);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not play that." });
        }
        return;
      }

      // FG's /kick: the GM sends a player away from the table.
      if (msg.type === "kick") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM can kick." });
          return;
        }
        const gone = kick(msg.name, { ban: Boolean(msg.ban) });
        if (!gone) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
        return;
      }
      // The GM's Ban list: read it, or let someone sit here again.
      if (msg.type === "bans") {
        if (client.role !== "dm") return;
        if (msg.action === "unban" && !unban(msg.name)) send(ws, { type: "error", reason: `${text(msg.name, "")} is not banned.` });
        else send(ws, { type: "bans", bans });
        return;
      }
      // Away (/afk, idle) and a raised hand: a player's own; the GM's for a player (name).
      if (msg.type === "presence") {
        const change = { ...(msg.afk !== undefined ? { afk: msg.afk } : {}), ...(msg.idle !== undefined ? { idle: msg.idle } : {}), ...(msg.hand !== undefined ? { hand: msg.hand } : {}) };
        if (client.role === "dm") {
          const seat = presenceOf(msg.name);
          if (!seat) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
          else setPresence(seat, change);
        } else setPresence(client, change);
        return;
      }
      // The GM rings a player's bell.
      if (msg.type === "ring") {
        if (client.role !== "dm") return;
        if (!ring(msg.name, client.name)) send(ws, { type: "error", reason: `Nobody called ${text(msg.name, "")} is at the table.` });
        return;
      }
      // The GM pulls the players' maps to the GM's view.
      if (msg.type === "view-pull") {
        if (client.role !== "dm") return;
        try {
          const done = pullView(msg, client.name);
          send(ws, { type: "notice", text: done.pulled ? `Pulled ${done.pulled} player${done.pulled === 1 ? "" : "s"} to your view.` : "No players to pull." });
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Not allowed." });
        }
        return;
      }
      // Ask the players: an owner rolls their character's part of the party's roll from its card (the GM anyone's).
      if (msg.type === "party-prompt-roll") {
        promptRoll(String(msg.prompt ?? ""), String(msg.member ?? ""), seatOf(client)).catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not roll that." }));
        return;
      }

      // The GM's Session Log: the sittings, one's chat, an export (answered as an op).
      if (msg.type === "chat-log") {
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, ...(ok ? { result } : { error }) });
        try {
          if (client.role !== "dm") throw new Error("The Session Log is the GM's (your own chat exports from the chat itself).");
          reply(true, sessionLog({ action: msg.action, id: msg.id, format: msg.format, title: msg.title }));
        } catch (error) {
          reply(false, null, error instanceof Error ? error.message : "Could not read the log.");
        }
        return;
      }

      // FG's /vote: a question everyone answers yes or no; the counts show to all.
      if (msg.type === "vote") {
        const question = text(msg.question, "").slice(0, 200);
        if (question) startVote(question, client);
        return;
      }
      if (msg.type === "vote-cast") {
        castVote(String(msg.id ?? ""), msg.choice, client.name);
        return;
      }
      // A ready check: the GM asks who is back at the table (after a break); each player answers I'm back.
      if (msg.type === "ready-check") {
        if (client.role === "dm") startReadyCheck(client);
        return;
      }
      if (msg.type === "ready-back") {
        if (client.role === "player") answerReady(String(msg.id ?? ""), client.name);
        return;
      }
      if (msg.type === "ready-end") {
        if (client.role === "dm") endReadyCheck();
        return;
      }
      // The GM's Folders window's Refresh, from a browser seat (the app's own window asks its backend directly).
      if (msg.type === "content-refresh") {
        if (client.role !== "dm") return;
        agentHandle.contentChanged?.();
        return;
      }
      // FG's /save: the GM saves the campaign now.
      if (msg.type === "save") {
        if (client.role !== "dm") return;
        // Only "saved" when it is on the disk (onChange returns false when the write failed).
        if (onChange("save") === false) send(ws, { type: "error", reason: "The campaign could not be saved to the disk. Check the drive has space and nothing has the campaign's files open, then save again. Changes are still pending." });
        else send(ws, { type: "notice", text: "Campaign saved." });
        return;
      }

      if (handleMapMessage(ws, client, msg)) return;
      if (handleCombatMessage(ws, client, msg)) return;

      // The party's watch order and formation: a player places their own
      // characters; the GM anyone, and fills, turns and clears the formation.
      if (msg.type === "party-order") {
        try {
          party.changeOrder(agentHandle, seatOf(client), msg);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        }
        return;
      }

      // Bastions (5E 2024): a player manages their own character's, the GM any, and advances the bastion turn.
      if (msg.type === "party-bastion") {
        try {
          const result = require("./bastion.cjs").bastionAction(agentHandle, seatOf(client), msg);
          send(ws, { type: "op-result", req: msg.req ?? null, ok: true, id: "", result });
        } catch (error) {
          send(ws, { type: "op-result", req: msg.req ?? null, ok: false, id: "", error: error instanceof Error ? error.message : "Could not do that." });
        }
        return;
      }

      // A shop (electron/shop.cjs): the GM makes and stocks it; a player opens one shared with them and buys for
      // their own character; the GM sells a character's item to it. Answered as an op.
      if (msg.type === "shop") {
        const seat = seatOf(client);
        const reply = (ok, result, error) => send(ws, { type: "op-result", req: msg.req ?? null, ok, id: result?.id ?? "", ...(ok ? { result } : { error }) });
        const { type: _type, req: _req, ...args } = msg;
        require("./shop.cjs")
          .shopAction(agentHandle, args, { seat, from: client.role === "dm" ? "GM" : client.name, readBook: agentHandle.readBookRecord })
          .then((result) => reply(true, result))
          .catch((error) => reply(false, null, error instanceof Error ? error.message : "Could not do that."));
        return;
      }

      // The party's stash, where players trade: put an item of your character's in, take one out into your character's gear.
      if (msg.type === "party-stash") {
        const seat = seatOf(client);
        const character = records.get(String(msg.character ?? ""), seat);
        if (!character || character.type !== "character" || (client.role !== "dm" && String(character.owner ?? "").toLowerCase() !== client.name.toLowerCase())) {
          send(ws, { type: "error", reason: "That is not your character." });
          return;
        }
        const who = client.role === "dm" ? "GM" : client.name;
        const run = msg.action === "put" ? party.stashPut(agentHandle, character, String(msg.key ?? ""), (changes) => editCharacter(agentHandle, character, changes, seat), who) : msg.action === "take" ? party.stashTake(agentHandle, character, String(msg.id ?? ""), who) : Promise.reject(new Error("Put or take."));
        run.catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }

      // The party sheet's actions (the GM's): award XP, hand out the parcel,
      // group checks and saves.
      // FG's Sell (unassigned items at a percent of their cost) and Identified / Identify All on the parcel.
      if (msg.type === "party-sell" || msg.type === "party-identify" || msg.type === "party-attack") {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM can do that." });
          return;
        }
        try {
          if (msg.type === "party-attack") party.partyAttack(agentHandle, msg.bonus ?? 0, client.name, Boolean(msg.secret));
          else if (msg.type === "party-sell") party.sellParcel(agentHandle, msg.percent ?? 50, client.name);
          else party.identifyParcel(agentHandle, text(msg.id, ""), msg.on !== false);
        } catch (error) {
          send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." });
        }
        return;
      }
      if (["party-award-xp", "party-award", "party-add-award", "party-distribute", "party-group"].includes(msg.type)) {
        if (client.role !== "dm") {
          send(ws, { type: "error", reason: "Only the GM can do that." });
          return;
        }
        const run =
          msg.type === "party-award-xp"
            ? party.awardXP(agentHandle, msg.xp, client.name, text(msg.member, ""), text(msg.reason, "").slice(0, 300))
            : msg.type === "party-add-award"
              ? party.addCustomAward(agentHandle, { reason: text(msg.reason, "").slice(0, 300), xp: msg.xp, memberId: text(msg.member, ""), awardNow: Boolean(msg.awardNow) }, client.name)
              : msg.type === "party-award"
                ? party.awardEntries(agentHandle, msg.kind, msg.id, client.name)
                : msg.type === "party-distribute"
                  ? party.distribute(agentHandle, client.name)
                  : msg.mode || msg.kind === "skill" || msg.skill
                    ? // The party sheet's group roll for every game: a check, save or skill; rolled now, or asked of the players.
                      party.partyRoll(agentHandle, { kind: ["check", "save", "skill"].includes(msg.kind) ? msg.kind : "check", attribute: text(msg.attribute, "").slice(0, 60), skill: text(msg.skill, "").slice(0, 60), dc: num(msg.dc ?? msg.cl, 0), mode: msg.mode === "ask" ? "ask" : "roll", members: Array.isArray(msg.members) ? msg.members.slice(0, 40) : undefined }, client.name)
                    : party.groupCheck(agentHandle, msg.kind === "save" ? "save" : "check", msg.attribute, msg.cl, client.name);
        run.catch((error) => send(ws, { type: "error", reason: error instanceof Error ? error.message : "Could not do that." }));
        return;
      }
    };
    // One bad message never stops the table: it is logged, and a seat that has not joined is closed.
    ws.on("message", (raw) => {
      // A seat sent away (kicked, banned) is heard no more, though its connection has not closed yet.
      if (client.leaving && client.joined) return;
      try {
        const done = modifierScope(client.joined ? clearKey(client) : "", () => onMessage(raw), client.joined ? { id: client.id, name: client.name, gm: client.role === "dm" } : null);
        if (done && typeof done.catch === "function") done.catch((error) => console.error("a table message failed", error));
      } catch (error) {
        console.error("a table message failed", error);
        if (!client.joined) ws.close();
        else send(ws, { type: "error", reason: "That could not be done." });
      }
    });

    ws.on("close", (code) => {
      clearTimeout(joinTimer);
      // Dropped, not sent away and not left on purpose (the page's Leave closes with 4000): the seat waits for a reconnect.
      if (client.joined && client.role === "player" && !client.leaving && code !== 4000 && clients.get(ws) === client) linger(ws);
      else removeClient(ws);
    });
    ws.on("error", () => {
      clearTimeout(joinTimer);
      ws.close();
    });
  });

  // The art library's pictures changed (some deleted, some added): every seat gets the map's tokens again, so none
  // keeps showing a picture that is gone (a creature's face is picked again).
  const detachArt = art?.onChanged?.(() => sendMaps());
  let bookTablesCache = { key: null, tables: [] };
  // What agents (the MCP server, the in-app assistant) use. They act as the GM.

  const applyTheaterAction = (msg) => {
    const action = String(msg?.action ?? "");
    if (action === "view") return theater.viewFor({ role: "dm", name: "Agent" });
    if (action === "create") theater.create(msg.act);
    else if (action === "update") theater.update(String(msg.id ?? ""), msg.patch);
    else if (action === "delete") theater.remove(String(msg.id ?? ""));
    else if (action === "duplicate") theater.duplicate(String(msg.id ?? ""));
    else if (action === "live") {
      audio.playAct(theater.setLive(String(msg.id ?? "")));
    } else if (action === "stop") theater.setLive(null);
    else if (action === "toggle-cast") theater.toggleCast(String(msg.actId ?? ""), String(msg.castId ?? ""), msg.visible);
    else if (action === "speak-cast") theater.speakCast(String(msg.actId ?? ""), String(msg.castId ?? ""));
    else if (action === "settings") theater.updateSettings(msg.settings);
    else throw new Error("Unknown theater action.");
    sendTheater();
    return theater.viewFor({ role: "dm", name: "Agent" });
  };

  const agentHandle = {
    torches: () => [...torchClocks.values()],
    torchAction: (tokenId, action) => torchAction(tokenId, action),
    theaterAction: (input) => applyTheaterAction(input),
    emitCombatVfxTest(vfx) {
      const currentScene = map.scene?.();
      if (!currentScene) throw new Error("No scene is open.");
      if (!vfx || typeof vfx !== "object") throw new Error("Provide a vfx payload.");
      const payload = { ...vfx, sceneId: currentScene.id, at: Date.now() };
      emitCombatVfx(payload);
      return payload;
    },
    // Whether a book is active here, and a refusal when it is not (its maps, pictures and records are off limits).
    activeBookId,
    requireActiveBook,
    // A book window can outlive activation or player access. Resolve its
    // original record on this shelf at the instant of the roll.
    readTableRecord(book, path, seat) {
      const id = activeBookId(book);
      if (!id || !canRead(seat, id)) throw new Error("That book is no longer available to this seat.");
      return books.record(id, path);
    },
    seat: { role: "dm", name: "Agent" },
    // A token a trap holds: save, damage, roll, apply or release (as the GM's Traps sprung strip).
    resolveTrap: (tokenId, action) => resolveTrap(map, String(tokenId ?? ""), action),
    // A damage card changed (combat.cjs landOn, applyCard): its chat line keeps it and
    // every seat that sees the line is told; players do not see hidden creatures on it.
    cardUpdate(id, view) {
      const line = [...chat].reverse().find((item) => item.roll?.card === id);
      if (!line) return;
      line.roll.apply = view;
      for (const [ws, client] of clients) {
        if (!seesLine(client, line)) continue;
        const shown = client.role === "dm" ? view : { ...view, targets: view.targets.filter((row) => !row.hidden) };
        send(ws, forPlayer(client, { type: "card", card: id, apply: shown }));
      }
      onChange("table");
    },
    // The Effects list: put on, take off, change, put out and relight, the GM's own effects.
    get effects() {
      return effects();
    },
    // Bookkeeping: ammunition, consumables, rations, light from the pack, the load, rest.
    get bookkeeping() {
      return bookkeeping();
    },
    // A turn starts: the templates of instant spells come off the map.
    onTurn() {
      try {
        map.clearTemplates({ role: "dm", name: "GM" }, { turn: true });
      } catch {
        /* no scene */
      }
    },
    // A token joins the fight: what it carried (a lit torch) moves onto its entry.
    takeTokenEffects(tokenId) {
      try {
        const list = map.tokenEffects(tokenId);
        if (list.length) map.setTokenEffects(tokenId, []);
        return list;
      } catch {
        return [];
      }
    },
    // A creature leaves the fight: its effects stay on its token.
    giveTokenEffects(tokenId, list) {
      try {
        map.setTokenEffects(tokenId, [...map.tokenEffects(tokenId), ...list]);
      } catch {
        /* its token is on another scene, or gone */
      }
    },
    // A spell with an area: its template placed where its caster points (at:
    // {x, y} world pixels, or a whole template {shape, x, y, size, angle}), the
    // creatures inside become the caster's targets, then the spell is cast.
    castWithTemplate: (who, power, at, seat, from, slot = 0) => castWithTemplate(who, power, at, seat, from, slot),
    // An entry's side changed on the tracker: its token follows (map.update tells the tracker back, which already agrees).
    syncTokenFaction(entry) {
      const token = entry.tokenId ? map.tokens().find((item) => item.id === entry.tokenId) : null;
      if (token && token.faction !== entry.faction) map.update(token.id, { faction: entry.faction }, { role: "dm", name: "GM" });
    },
    syncTokenHidden(entry) {
      const token = entry.tokenId ? map.tokens().find((item) => item.id === entry.tokenId) : null;
      if (token && Boolean(token.hidden) !== Boolean(entry.hidden)) map.update(token.id, { hidden: Boolean(entry.hidden) }, { role: "dm", name: "GM" });
    },
    // The campaign's ruleset ("Castles & Crusades", "D&D 5E", "Worldbuilding").
    ruleset: () => ruleset,
    // FG's character list: every character's face, who holds it, who is seated.
    roster: () => rosterView(),
    characterOwner: (id, action, player) => characterOwner(id, action, player),
    // A character's own edit (as its sheet makes it), for the agent's tools.
    editCharacter: (record, changes, seat = { role: "dm", name: "GM" }) => editCharacter(agentHandle, record, changes, seat),
    // Players' accounts: list, create, password, remove (accountAction).
    accounts: (input) => accountAction(input),
    records,
    dice,
    options: () => ({ ...getOptions() }),
    // The turn timer as the GM is sent it (kraken_combat view): seconds a turn has, milliseconds left, endAtZero.
    turnTimer: () => turnTimerState(null),
    // A house rule of the campaign's game (its manifest's settings): the GM's choice, if it is one the game
    // offers, else the game's default.
    houseRule: (key) => houseRule(key),
    houseRuleKeys: () => gameOptionsNow().map((entry) => entry.key),
    // The game's options as Settings > Game options shows them: each with its group, kind, choices and value now.
    gameOptions: () => gameOptionsNow().map((item) => ({ key: item.key, group: item.group ?? "", label: item.label, kind: item.kind, value: houseRule(item.key), default: item.default, ...(item.options ? { choices: item.options.map((option) => (typeof option === "string" ? option : option.value)) } : {}), ...(item.min !== undefined ? { min: item.min, max: item.max } : {}), ...(item.hint ? { hint: item.hint } : {}) })),
    // The active books' random tables (the 2E krits find their Krits & Fumbles book's), read once per set of active books.
    // shared: only the books shared with the players (a player rolls a table of the handbook they can read).
    bookTables: ({ shared = false } = {}) => {
      const names = [...shelf.active].filter((id) => !shared || shelf.shared.has(id)).map((id) => books?.info(id)).filter((info) => info && fits(info)).map((info) => books?.file?.(info.id) || info.name);
      const key = `${shared}|${names.join("|")}`;
      if (bookTablesCache.key !== key) {
        bookTablesCache = {
          key,
          tables: names.flatMap((name) => {
            try {
              return require("./library.cjs").tables(name);
            } catch {
              return [];
            }
          }),
        };
      }
      return bookTablesCache.tables;
    },
    moduleSet,
    // A book written to the shelf (a module exported from the campaign): every seat's shelf again.
    booksChanged: () => shelfChanged(),
    // A book made from a PDF (its battles' spots are rough: electron/floorPlan.cjs places them on the floor).
    bookFromPdf: (name) => Boolean(books?.list().find((info) => info.id === name || info.name === name || info.title === name)?.fromPdf),
    // A map record's picture bytes from its book (image.palace: its layer's bitmap), for reading its floor.
    bookPictureOf: (name, imagePath) => {
      const info = books?.list().find((item) => item.id === name || item.name === name || item.title === name);
      if (!info) return null;
      const record = require("./library.cjs").find(info.name, `${imagePath}@${info.name}`);
      const layers = record?.data?.image?.layers?.layer;
      const bitmap = (Array.isArray(layers) ? layers : [layers]).find((layer) => layer?.bitmap)?.bitmap;
      return bitmap ? books.picture(info.id, String(bitmap))?.bytes ?? null : null;
    },
    // A campaign image (Campaign > Images: the GM's own picture, or a book's made a map) as a module export takes it:
    // its picture (the one Map Studio painted, if any), size, and the walls, doors, lights and grid kept for it.
    mapForExport(record) {
      const data = record?.data ?? {};
      const { fgModuleBundle, pictureSize } = require("./importers/fgMaps.cjs");
      let sceneId = "";
      let bytes = null;
      let file = String(data.file ?? "");
      if (data.own) {
        sceneId = ownMapId(file);
        const full = ownMapFile(file);
        bytes = studioPicture?.(sceneId) ?? (full ? fs.readFileSync(full) : null);
      } else if (data.book && file) {
        const wanted = require("./library.cjs").resolved(String(data.book));
        try {
          const bundle = fgModuleBundle(wanted, { file, all: true, picture: (id) => studioPicture?.(id) ?? null });
          sceneId = bundle.scenes[0]?.id ?? "";
        } catch {
          /* a picture no image record draws: its scene id follows its bytes, below */
        }
        const found = books?.picture?.(String(data.book), file);
        bytes = (sceneId ? studioPicture?.(sceneId) : null) ?? found?.bytes ?? null;
        if (!sceneId && bytes) {
          // As a bare picture opened as a map (src/foundry/importBundle.ts pictureBundle): FNV over the bytes.
          let hash = 2166136261;
          const step = Math.max(1, Math.floor(bytes.length / 4096));
          for (let index = 0; index < bytes.length; index += step) hash = Math.imul(hash ^ bytes[index], 16777619) >>> 0;
          hash = Math.imul(hash ^ bytes.length, 16777619) >>> 0;
          sceneId = `pic-${hash.toString(36)}`;
        }
      }
      if (!bytes) throw new Error(`The picture of ${record?.name ?? "that image"} was not found.`);
      const size = pictureSize(bytes);
      if (!size) throw new Error(`${record?.name ?? "That image"} is not a picture Maelstrom can read.`);
      const painted = Boolean(studioPicture?.(sceneId));
      const ext = painted ? ".webp" : (/\.(png|jpe?g|webp|gif)$/i.exec(file)?.[0] ?? ".png").toLowerCase();
      return { sceneId, bytes: new Uint8Array(bytes), ext, width: size.width, height: size.height, ...map.mapOf(sceneId) };
    },
    // A record's own picture (an NPC's portrait or token, an item's picture) as a module export takes it: the art
    // library's file, or the book's picture it names ("images/x.webp@Book"). null: not to be found.
    pictureForExport(reference, source = "") {
      const id = String(reference ?? "").trim();
      if (!id) return null;
      if (art?.has?.(id)) {
        const file = art.file(id);
        let bytes = null;
        try {
          bytes = file ? (file.read ? file.read() : fs.readFileSync(file.path)) : null;
        } catch {
          bytes = null;
        }
        return bytes ? { bytes: new Uint8Array(bytes), ext: (path.extname(id) || ".png").toLowerCase() } : null;
      }
      const found = modulePicture(id, source);
      return found ? { bytes: new Uint8Array(found.bytes), ext: (path.extname(id.split("@")[0]) || ".png").toLowerCase() } : null;
    },
    // A record an active book's page links to (Copy to campaign), read from the book.
    async readBookRecord(book, bookPath) {
      requireActiveBook(String(book));
      const file = books?.file?.(String(book));
      if (file) await prepareModule(file);
      return books?.record(String(book), String(bookPath)) ?? null;
    },
    setOptions,
    roll: (formula, label, from = "Agent", secret = false, extra = null) => rollDice(formula, label, from, "agent", undefined, secret, extra),
    // A roll read through the modifier stack of the seat whose request this is (kind: attack, save, check, damage...).
    act: (formula, kind = "roll", label = "", options = {}) => actRoll(formula, kind, label, options),
    // A seat's modifier stack (FG's modifier box): view, add, remove, set, clear, key (who: a player's name; the GM's by default).
    modifiers: (args = {}, who = "@gm") => modifiers.act(!who || who === "GM" ? "@gm" : who, args),
    // Posts a roll already made (an attack decides HIT or MISS before its card goes out).
    // extra.playersOnly: the players' own line (the GM has the full one), FG's results hidden from players.
    postRoll: (result, label, from = "Agent", secret = false, extra = null) => {
      const { playersOnly, ...rollExtra } = extra ?? {};
      return addChat({ id: "agent", from: text(from, "Agent").slice(0, 24), text: "", roll: { ...result, label: text(edgeTagged(result, label), "").slice(0, 160), ...rollExtra }, at: Date.now(), ...(secret ? { secret: true } : {}), ...(playersOnly ? { playersOnly: true } : {}) });
    },
    // A chat line with a link (a record, a page, a picture), or the GM's Share of a record's text.
    sayLink: (line, link, { from = "Agent", share = false, secret = false, extra = {} } = {}) => {
      const clean = cleanSlot(link);
      if (!clean) throw new Error("Give a link: { kind: record|sheet|note|book|picture|sound|dice|macro, ... }.");
      const shared = share ? sharedText(clean) : null;
      if (share && !shared) throw new Error("Only a record (an item, an NPC, a note...) can be shared.");
      return addChat({ id: "agent", from: text(from, "Agent").slice(0, 24), text: text(line, "").slice(0, 500) || clean.label, at: Date.now(), link: clean, ...(shared ? { share: shared } : {}), ...(secret ? { secret: true } : {}), ...extra, ...(extra.lang ? { understood: understoodBy(extra.lang) } : {}) });
    },
    say: (line, from = "Agent", secret = false, extra = {}) =>
      addChat({ id: "agent", from: text(from, "Agent").slice(0, 24), text: text(line, "").slice(0, 500), at: Date.now(), ...(secret ? { secret: true } : {}), ...extra, ...(extra.lang ? { understood: understoodBy(extra.lang) } : {}) }),
    kick: (name, how = {}) => kick(name, how),
    // The Players window's controls: the Ban list, Unban, Ring bell, a player away, a raised hand lowered, View as.
    bans: () => bans.map((ban) => ({ ...ban })),
    unban: (name) => unban(name),
    ring: (name, from = "GM") => ring(name, from),
    presence(name, change) {
      const seat = presenceOf(name);
      if (!seat) return null;
      setPresence(seat, change);
      return playerList().find((item) => item.id === seat.id) ?? null;
    },
    viewAs(name) {
      const wanted = text(name, "");
      if (wanted && !presenceOf(wanted) && !records.list({ type: "character", owner: wanted }).length) throw new Error(`No player called ${wanted} at this table.`);
      if (testing) setPlaytest(false);
      previewing = Boolean(wanted);
      previewAs = wanted.slice(0, 24);
      sendMaps();
      return previewing ? { viewingAs: previewAs } : { viewingAs: null };
    },
    pullView: (view, from = "Agent") => pullView(view, from),
    vote: (question, by = "Agent") => startVote(text(question, "").slice(0, 200), { id: "agent", name: by }),
    // Ask the players: a party roll's card (party.cjs partyRoll), and a row of it rolled (as its owner's click, or the GM's).
    prompt: (spec, from = "GM") => postPrompt(spec, from),
    promptRoll: (promptId, memberId, seat = { role: "dm", name: "GM" }) => promptRoll(String(promptId ?? ""), String(memberId ?? ""), seat),
    prompts: () => chat.filter((line) => line.prompt).map((line) => line.prompt),
    votes: () => chat.filter((line) => line.vote).map((line) => line.vote),
    // The ready check: start one (every player at the table is asked), answer for a player (as their I'm back), end it, or read it.
    readyCheck: (action = "status", player = "") => {
      if (action === "start") return startReadyCheck({ id: "agent", name: "GM" });
      if (action === "back") {
        const ready = openReady();
        if (!ready) throw new Error("There is no ready check open.");
        if (!ready.waiting.some((item) => sameName(item, player))) throw new Error(`${player || "That player"} is not waiting in the ready check (waiting: ${ready.waiting.join(", ") || "nobody"}).`);
        return answerReady(ready.id, player);
      }
      if (action === "end") return endReadyCheck() ?? { open: false };
      return openReady() ?? [...chat].reverse().find((line) => line.ready)?.ready ?? null;
    },
    save: () => onChange("save"),
    // The GM's Folders window's Refresh: the art read again, every seat's book shelf and lists sent again,
    // while the table stays up (no one is sent away).
    contentChanged() {
      art?.forget?.();
      for (const [ws, client] of clients) send(ws, { type: "books", ...shelfView(client) });
      broadcast({ type: "content-refreshed", at: Date.now() });
      broadcast({ type: "dice-packs-updated" });
    },
    // The GM's /clear: the GM's chat windows clear, now and when they come back.
    clearChat() {
      chatCleared.set("@gm", Date.now());
      for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "chat-cleared" });
      onChange("table");
      return { cleared: true };
    },
    chatLog: (count = 20) => chat.slice(-Math.max(1, Math.min(MAX_CHAT, Number(count) || 20))),
    // The Session Log: sessions, session (id), export (id, format md|html), archive (the sitting so far).
    sessionLog: (args = {}) => sessionLog(args),
    players: () => playerList(),
    scene: () => scene,
    // The map the GM works on: the image window's while one is open (the same master), else the table's.
    get map() {
      return gmMap();
    },
    tableMap: map,
    combat,
    viewFor: (name) => map.viewFor({ role: "player", name }, ""),
    decals: () => decals,
    tiles: () => tiles,
    wallpapers: () => wallpapers,
    gmIcons: () => gmIcons,
    towers: () => towers,
    dicePacks: () => dicePacks,
    calendar: () => calendar,
    // Progress clocks and the Score panel's state (clocks.cjs).
    clocks: () => clocks,
    readAloud: (words, title) => readAloud(words, title),
    sounds: () => sounds,
    playSound: audio.playSound,
    stopSounds: () => (broadcast({ type: "sound-stop" }), { stopped: true }),
    ambience: audio.ambience,
    music: audio.music,
    soundscape: audio.soundscape,
    sceneSound: audio.sceneSound,
    storeTiles,
    // Books: what there is, a book's contents and pages, and sharing.
    books: () => shelfFor({ role: "dm" }),
    // A person's own settings (the GM's, or a player's by name), read or set.
    prefs(who = "@gm", patch) {
      const key = who === "GM" || who === "" ? "@gm" : who;
      if (patch === undefined) return prefs.get(key);
      const before = prefs.get(key).color;
      const next = prefs.set(key, patch);
      for (const [ws, seat] of clients) if (prefsKey(seat) === key) send(ws, { type: "prefs", prefs: next });
      if (next.color !== before) sendMaps();
      return next;
    },
    diceLook,
    // A seat's quick slots (the GM's, or a player's by name), read or set.
    quickSlots(who = "@gm", slots) {
      const key = who === "GM" || who === "" ? "@gm" : who;
      if (slots !== undefined) {
        const cleaned = cleanSlots(slots);
        quickSlots.set(key, cleaned);
        for (const [ws, seat] of clients) if (clearKey(seat) === key) send(ws, { type: "quickslots", slots: cleaned });
        onChange("table");
      }
      return quickSlots.get(key) ?? cleanSlots([]);
    },
    activateBook,
    bookContents: async (book) => {
      if (!books) throw new Error("There are no books here.");
      const file = books.file?.(book);
      if (file) await prepareModule(file);
      return contentsFor(book);
    },
    // The words of every active book (Books' Search inside books); player: as that player would find them.
    findInBooks: (query, { player = "", limit = 50 } = {}) => findInBooks(player ? { role: "player", name: String(player) } : { role: "dm" }, query, limit),
    bookPage: async (book, page) => {
      if (!books) throw new Error("There are no books here.");
      const file = books.file?.(book);
      if (file) await prepareModule(file);
      return pageFor({ role: "dm" }, book, page);
    },
    // The GM's change to a book's contents (set: its chapters, sections and pages; revert: the book's own).
    editBookContents: (change) => setBookContents(change),
    // The GM's change to a book page (set: name and blocks; revert: the book's own page again).
    editBookPage: (change) => setBookPage(change),
    shelf: shelfView,
    bookSounds: () => Object.fromEntries(bookSounds),
    setBookSound,
    shareBook,
    showImage,
    hideImage,
    triggers: getSoundTriggers,
    setTriggers,
    packTriggers: () => packTriggers(),
    setPackTrigger,
    // The GM's portraits and tokens (artLibrary.cjs), as the pickers show them.
    art: (kind) => (art ? art.list(kind) : []),
    // The map shared: open on every player's screen (the GM's Share with players).
    shareMap(on = true, to = []) {
      if (!scene) throw new Error("No scene is on the table.");
      holdBack(scene.id, !on);
      // to: only these players (FG's share with chosen players); none: everyone.
      const names = Array.isArray(to) ? to.map((name) => text(name, "").slice(0, 40)).filter(Boolean).slice(0, 40) : [];
      if (on && names.length) sharedTo.set(scene.id, names);
      else if (on) sharedTo.delete(scene.id);
      onChange("table");
      broadcastScene();
      sendMaps();
      if (on) for (const [ws, other] of clients) if (!hiddenFor(other)) send(ws, { type: "map-share", name: scene.name, ...(names.length ? { to: names } : {}) });
      return on ? { shared: scene.name, ...(names.length ? { to: names } : {}) } : { notShared: scene.name };
    },
    // A ruler shown to the table (the agent measuring), and cleared.
    ruler(points) {
      if (!scene) throw new Error("No scene is on the table.");
      relayRuler({ id: "agent", name: "Agent", role: "dm", color: "#f4f1ea" }, points);
    },
    // A ping on the map at a square, as a GM's click would make.
    ping(col, row, from = "Agent") {
      if (!scene) throw new Error("No scene is on the table.");
      const at = map.squareCenter(col, row, 1);
      broadcast({ type: "ping", x: at.x, y: at.y, from: text(from, "Agent").slice(0, 24), color: "#f4f1ea" });
      return at;
    },
    // A square's centre and the size of one square, in map pixels (the view pull's place).
    square: (col, row) => (scene ? { ...map.squareCenter(col, row, 1), size: map.squareSize() } : null),
  };

  // Use the same store, validation and permissions for every game's combat
  // hooks. A manual edit of the very same field still saves immediately.
  const combatTable = Object.create(agentHandle);
  combatTable.records = {
    ...records,
    update(id, patch, seat, options) {
      return records.update(id, patch, seat, { ...options, combat: true });
    },
  };

  // FG's /kick; ban: they may not sit here again (by name, and by the address they came from), until unbanned.
  function kick(name, { ban = false, reason = "" } = {}) {
    const entry = [...clients.entries()].find(([, client]) => client.role !== "dm" && sameName(client.name, name));
    // A player whose connection dropped can be banned too (their seat is waiting for them).
    const held = entry ? null : [...lingering.values()].find((item) => sameName(item.client.name, name))?.client ?? null;
    const client = entry ? entry[1] : held;
    if (!client) {
      if (!ban || !text(name, "")) return null;
      // Not at the table: banned by name alone.
      if (!bannedAs(name, "")) bans.push({ name: text(name, "").slice(0, 24), address: "", at: Date.now() });
      onChange("table");
      sendBans();
      return text(name, "").slice(0, 24);
    }
    client.leaving = true;
    if (held) {
      unlinger(held.name);
      broadcast({ type: "players", players: playerList() });
      sendRoster();
    }
    if (ban) {
      if (!bannedAs(client.name, client.address)) bans.push({ name: client.name, address: isLoopback(client.address) ? "" : client.address, at: Date.now() });
      onChange("table");
      sendBans();
    }
    if (entry) {
      const [ws] = entry;
      send(ws, { type: "kicked", reason: reason || (ban ? "The GM has banned you from this table." : "The GM has asked you to leave the table.") });
      // Off the table now; the connection closed after the message is sent, and cut if it does not close.
      removeClient(ws);
      setTimeout(() => ws.close(4001, "kicked"), 50);
      setTimeout(() => ws.terminate(), 2000).unref?.();
    }
    addChat({ id: "table", from: "Table", text: `${client.name} has left the table.`, at: Date.now(), kind: "story" });
    return client.name;
  }
  // The GM rings a player's bell (a chime and a flash on their screen alone).
  function ring(name, from = "GM") {
    const entry = [...clients.entries()].find(([, client]) => client.role !== "dm" && sameName(client.name, name));
    if (!entry) return null;
    send(entry[0], { type: "bell", from: text(from, "GM").slice(0, 24) });
    return entry[1].name;
  }
  // Away (/afk, or idle at the keyboard) and a raised hand: a player's own, or set by the GM for a player.
  function setPresence(client, change) {
    const before = `${Boolean(client.afk)}${Boolean(client.idle)}${Boolean(client.handUp)}`;
    if (change.afk !== undefined) client.afk = Boolean(change.afk);
    if (change.idle !== undefined) client.idle = Boolean(change.idle);
    if (change.hand !== undefined) client.handUp = Boolean(change.hand);
    if (before === `${Boolean(client.afk)}${Boolean(client.idle)}${Boolean(client.handUp)}`) return false;
    broadcast({ type: "players", players: playerList() });
    if (change.hand === true) for (const [ws, seat] of clients) if (seat.role === "dm") send(ws, { type: "hand", name: client.name });
    return true;
  }
  function presenceOf(name) {
    return [...clients.values()].find((client) => client.role !== "dm" && sameName(client.name, name)) ?? null;
  }
  // The GM pulls every player's map to a place: its centre and how much of it shows (world pixels).
  function pullView(view, from = "GM") {
    const x = num(view?.x, NaN);
    const y = num(view?.y, NaN);
    const width = Math.max(50, Math.min(1e6, num(view?.width, 0) || 1200));
    const height = Math.max(50, Math.min(1e6, num(view?.height, 0) || 800));
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e7 || Math.abs(y) > 1e7) throw new Error("Where to?");
    if (!scene) throw new Error("No scene is on the table.");
    if (sceneHiddenNow()) throw new Error("The map is not shared with the players.");
    const message = { type: "view-pull", x, y, width, height, from: text(from, "GM").slice(0, 24) };
    // Only the seats the map is shown to (a map shared with some players moves only theirs).
    for (const [ws, client] of clients) if (client.role !== "dm" && !hiddenFor(client)) send(ws, message);
    return { pulled: [...clients.values()].filter((client) => client.role !== "dm" && !hiddenFor(client)).length, x, y, width, height };
  }
  const { archiveSession, sessionLog } = createSessionLog({
    chat, sessions, thisSession, sessionStore,
  });
  const { startVote, openReady, startReadyCheck, answerReady, endReadyCheck, castVote } = createVotes({
    onChange, clients, chat, sameName, addChat, broadcast,
  });

  // A player's chosen colour by name (their tokens' ring), else the table's for that name.
  function tokenColorOf(name) {
    return prefs.get(String(name)).color ?? playerColor(String(name));
  }
  // A ruler to the other seats on this map (points [x, y, ...]: start, waypoints, end; none clears it).
  // The GM measuring on a private image, or a map held back, reaches no player.
  const rulerAt = new Map();
  function relayRuler(client, raw) {
    const points = Array.isArray(raw) ? raw.slice(0, 66).map(Number) : [];
    if (points.length % 2 || points.some((value) => !Number.isFinite(value) || Math.abs(value) > 1e7)) return;
    const clearing = points.length < 4;
    // At most about 25 a second from one seat (a clear always goes).
    const now = Date.now();
    if (!clearing && now - (rulerAt.get(client.id) ?? 0) < 40) return;
    rulerAt.set(client.id, now);
    const privateToGm = client.role === "dm" && gmMap() === prep;
    const out = { type: "ruler", from: text(client.name, "GM").slice(0, 24), id: String(client.id ?? client.name), sceneId: scene?.id ?? null, color: client.color ?? playerColorOf(client), points: clearing ? [] : points };
    for (const [ws, other] of clients) {
      if (other === client) continue;
      if (other.role !== "dm" && (privateToGm || hiddenFor(other))) continue;
      send(ws, out);
    }
  }

  function playerColorOf(client) {
    return prefs.get(prefsKey(client)).color ?? (client.role === "dm" ? "#f4f1ea" : playerColor(client.name));
  }

  // Bookkeeping starts with the table: the day counting from today, the load's effects kept as records change.
  void bookkeeping().start();

  return {
    // The players at the table now (the Find a game list shows it).
    playerCount: () => [...clients.values()].filter((item) => item.joined && item.role === "player").length,
    listen({ port, password: nextPassword }) {
      password = String(nextPassword ?? "").trim();
      hostToken = crypto.randomBytes(24).toString("hex");
      relaySecret = crypto.randomBytes(24).toString("hex");
      return Promise.all([map.ready, combat.ready]).then(() => new Promise((resolve, reject) => {
        const onError = (error) => reject(error);
        server.once("error", onError);
        // Every network, for LAN and internet players; tests set KRAKEN_BIND to 127.0.0.1.
        server.listen(port, process.env.KRAKEN_BIND || "0.0.0.0", () => {
          server.off("error", onError);
          server.on("error", (error) => console.error("table server", error));
          const address = server.address();
          resolve({
            port: typeof address === "object" && address ? address.port : port,
            hostToken,
            relaySecret,
            addresses: lanAddresses(),
          });
        });
      }));
    },
    setImage(bytes, mime, { stage = false } = {}) {
      if (!bytes || bytes.length === 0) {
        if (!stage) {
          image = null;
          imageVersion += 1;
        }
        return "";
      }
      // A picture, or an animated map (a .webm or .mp4 video).
      const type = typeof mime === "string" && (mime.startsWith("image/") || mime === "video/webm" || mime === "video/mp4") ? mime : "application/octet-stream";
      const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
      const entry = { bytes: buf, mime: type, hash: hashOf(buf) };
      if (stage) {
        rememberStagedImage(entry);
        return entry.hash;
      }
      image = entry;
      stagedImages.delete(entry.hash);
      if (preloaded && preloaded.hash === image.hash) preloaded = null;
      imageVersion += 1;
      return image.hash;
    },
    // Preload for players (Foundry's Preload Scene): the next map's picture fetched by every player's browser now,
    // at the address it will have when the GM shows it. Returns how many players were asked.
    preloadImage(bytes, mime) {
      if (!bytes || bytes.length === 0) return 0;
      const type = typeof mime === "string" && (mime.startsWith("image/") || mime === "video/webm" || mime === "video/mp4") ? mime : "application/octet-stream";
      preloaded = { bytes: Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes), mime: type };
      preloaded.hash = hashOf(preloaded.bytes);
      let asked = 0;
      for (const [ws, client] of clients) {
        if (client.role === "dm" || !client.assetToken) continue;
        send(ws, { type: "preload", url: `/table/image?token=${client.assetToken}&v=${preloaded.hash}`, video: type.startsWith("video/") });
        asked += 1;
      }
      return asked;
    },
    // Token pictures from the GM's adventure, by Foundry token id, so players see them too.
    // Kept (keep): an image opened in the GM's image window adds its own, the table's stay.
    setTokenArt(list, keep = false) {
      if (!keep) tokenArt.clear();
      for (const item of Array.isArray(list) ? list.slice(0, 400) : []) {
        if (!item || typeof item.id !== "string" || !item.bytes || item.bytes.length === 0 || item.bytes.length > 8 * 1024 * 1024) continue;
        // A picture, or an animated token (a .webm with its transparency).
        const mime = typeof item.mime === "string" && (item.mime.startsWith("image/") || item.mime === "video/webm") ? item.mime : "application/octet-stream";
        tokenArt.set(item.id.slice(0, 80), { bytes: Buffer.from(item.bytes), mime });
      }
      sendMaps();
    },
    // A short save deadline should not walk every record or map.
    saveSection(kind) {
      if (kind === "combat") return combat.persisted();
      if (kind === "map") return map.persisted();
      if (kind === "options") return getOptions();
      if (kind === "bookEdits") return Object.fromEntries(bookEdits);
      if (kind === "bookContents") return Object.fromEntries(bookContents);
      if (kind === "books") return { ...shelfView(), readWith: shelf.readWith, dismissed: [...shelf.dismissed] };
      throw new Error("Unknown campaign section");
    },
    persisted({ includeRecords = true } = {}) {
      return {
        chat: chat.slice(),
        options: getOptions(),
        map: map.persisted(),
        heldBack: [...heldBack],
        sharedTo: Object.fromEntries(sharedTo),
        // (The one-map form an older save kept, cleared: the save merges over what was there.)
        hiddenSceneId: null,
        combat: combat.persisted(),
        calendar: calendar.persisted(),
        clocks: clocks.persisted(),
        theater: theater.persisted(),
        ...(includeRecords ? { records: records.toJSON() } : {}),
        dice: dice.toJSON(),
        ...audio.save(),
        books: { ...shelfView(), readWith: shelf.readWith, dismissed: [...shelf.dismissed] },
        soundTriggers: getSoundTriggers(),
        torches: [...torchClocks.values()].map(({ key, lightName, totalMs, leftMs, warned }) => ({ key, lightName, totalMs, leftMs: Math.max(0, Math.round(leftMs)), warned: Boolean(warned) })),
        soundTriggersVersion: TRIGGERS_VERSION,
        // The doors' trigger was added to this campaign's triggers once; one the GM deletes stays deleted.
        soundTriggersDoors: true,
        // The greatsword, hand axe and hobgoblin triggers were mended once (soundCatalog mendTriggers).
        soundTriggersMended: true,
        // The blaster and laser triggers were added once (soundCatalog energyTriggers).
        soundTriggersEnergy: true,
        // The spells' crit and fumble triggers and Arcane's hit were added once (soundCatalog spellTriggers).
        soundTriggersSpells: true,
        // The GM's on/off for the sound packs' own triggers.
        soundPackTriggers: Object.fromEntries(getPackSwitches()),
        chatCleared: Object.fromEntries(chatCleared),
        quickSlots: Object.fromEntries(quickSlots),
        modifiers: modifiers.toJSON(),
        sessions,
        bookSounds: Object.fromEntries(bookSounds),
        bookEdits: Object.fromEntries(bookEdits),
        bookContents: Object.fromEntries(bookContents),
        bans,
      };
    },
    // What agents (the MCP server, the in-app assistant) use. They act as the GM.
    agent: agentHandle,
    ruleset: () => ruleset,
    snapshot() {
      return {
        players: playerList(),
        tokens: map.tokens().map((token) => ({ ...token })),
        sceneId: scene?.id ?? null,
        imageBytes: image?.bytes.length ?? 0,
      };
    },
    stop() {
      stopped = true;
      stopBookLoader();
      detachArt?.();
      detachShelf();
      clearInterval(heartbeat);
      clearInterval(torchInterval);
      stopCombatTimers();
      // The sitting's chat into the Session Log's archive.
      try {
        archiveSession();
      } catch {
        /* the log stays in the campaign's chat as far as it goes */
      }
      for (const held of lingering.values()) clearTimeout(held.timer);
      lingering.clear();
      // 4003: the table closed (the GM left): players go back to the join screen, not into a reconnect.
      for (const ws of clients.keys()) ws.close(4003, "closed");
      clients.clear();
      wss.close();
      return new Promise((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        // A connection that does not answer the close (a stalled browser) is cut after a moment, so stopping never
        // waits on it (the app's quit gives the backend only so long).
        const cut = setTimeout(() => {
          for (const ws of wss.clients) ws.terminate();
          server.closeAllConnections?.();
        }, 500);
        server.close(() => {
          clearTimeout(cut);
          resolve();
        });
      });
    },
  };
}

module.exports = { createTableServer, decideRole, lanAddresses, eachAddress, diceLook, DICE_THEMES, DICE_MATERIALS, DICE_EFFECTS, DICE_FONTS, DICE_INCLUSIONS, DICE_EMBLEMS };
