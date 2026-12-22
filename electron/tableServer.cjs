const { createTableAudio } = require("./table/audio.cjs");
const { createQuickSlots } = require("./table/quickSlots.cjs");
const { createItemReceipts } = require("./table/itemReceipts.cjs");
const { createBookPages } = require("./table/bookPages.cjs");
const { cleanBookFixFlags, toggleBookFixFlag, inspectBookFixes, applyBookFixes } = require("./bookFixes.cjs");
const { createTorchTimers } = require("./table/torches.cjs");
const { createSessionLog } = require("./table/sessionLog.cjs");
const { createVotes } = require("./table/votes.cjs");
const { editCharacter, edgeTagged } = require("./table/permissions.cjs");
const { createTrapHandlers } = require("./table/traps.cjs");
const { createCombatHandlers } = require("./table/combatHandlers.cjs");
const { createMapHandlers } = require("./table/mapHandlers.cjs");
const { createTableTriggers } = require("./table/triggers.cjs");
const { createTableBooks } = require("./table/books.cjs");
const { createTableChat } = require("./table/chat.cjs");
const { createTableSessions } = require("./table/sessions.cjs");
const { createWsDispatch } = require("./table/wsDispatch.cjs");
const { eachAddress, lanAddresses, decideRole } = require("./table/addresses.cjs");
const { text, num } = require("./table/values.cjs");
const { DICE_THEMES, DICE_MATERIALS, DICE_EFFECTS, DICE_FONTS, DICE_INCLUSIONS, DICE_EMBLEMS, diceLook } = require("./table/dice.cjs");
const { MAX_CHAT, savedChat } = require("./table/chatHistory.cjs");
const { WEB_ROOT, createTableHttp } = require("./table/http.cjs");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");
const { createRecordStore, viewFor } = require("./records.cjs");
// The players' view of the party sheet and the records (records.cjs viewFor).
const PLAYER_VIEW = { role: "player", name: "" };
const GM_SEAT = { role: "dm", name: "GM" };
const sameName = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
const { TRIGGERS_VERSION } = require("./soundCatalog.cjs");
const { createDice } = require("./dice.cjs");
const { createModifiers } = require("./modifiers.cjs");
const worldbuilding = require("./worldbuilding.cjs");
const dnd5e = require("./dnd5e.cjs");
const { createMapState, playerColor } = require("./mapState.cjs");
const { createPrefsStore } = require("./prefs.cjs");
const { createTheaterStore } = require("./theater.cjs");
const party = require("./party.cjs");
const { createCombat } = require("./combat.cjs");
const { modulePicture, prepareModule } = require("./importers/fgModule.cjs");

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
  // When each seat last cleared its chat (/clear), by name (the GM's as "@gm"):
  // its screen shows only newer lines, also after a restart. The table's own
  // record (the agent's chat log) keeps them.
  const chatCleared = new Map(Object.entries(saved.chatCleared && typeof saved.chatCleared === "object" ? saved.chatCleared : {}).filter(([, at]) => Number.isFinite(at)));
  const clearKey = (client) => (client.role === "dm" ? "@gm" : client.name);
  // Who may not sit here (the GM's Ban, kept with the campaign): a name, and the address it came from (never this computer's).
  const bans = (Array.isArray(saved.bans) ? saved.bans : [])
    .filter((ban) => ban && (typeof ban.name === "string" || typeof ban.address === "string"))
    .slice(0, 200)
    .map((ban) => ({ name: text(ban.name, "").slice(0, 24), address: text(ban.address, "").slice(0, 60), at: num(ban.at, 0) }));
  // The seat whose request is being handled now (and when).
  let asking = null;
  const {
    send,
    broadcast,
    playerList,
    accountAction,
    rosterView,
    sendRoster,
    speaksAs,
    takeCharacter,
    characterOwner,
    broadcastScene,
    unban,
    kick,
    ring,
    setPresence,
    presenceOf,
    attachWebSocket,
    stopSessions,
  } = createTableSessions({
    PLAYER_VIEW,
    clients,
    lingering,
    bans,
    accounts,
    prefs,
    prefsKey,
    clearKey,
    ruleset,
    itemReceipts,
    getBookSounds: () => bookSounds,
    getBookFixFlags: () => bookFixFlags,
    sameName,
    getPassword: () => password,
    getHostToken: () => hostToken,
    getRelaySecret: () => relaySecret,
    getScene: () => scene,
    getImage: () => image,
    getPreloaded: () => preloaded,
    getImageVersion: () => imageVersion,
    getRecords: () => records,
    getMap: () => map,
    getCalendar: () => calendar,
    getClocks: () => clocks,
    getTheater: () => theater,
    getAudio: () => audio,
    getModifiers: () => modifiers,
    getOptions: () => getOptions(),
    getAgentHandle: () => agentHandle,
    setAsking: (next) => { asking = next; },
    packGamesNow,
    hiddenFor,
    emptyView,
    seatOf,
    combatFor: (client) => combatFor(client),
    chatFor: (client) => chatFor(client),
    forPlayer: (client, value) => forPlayer(client, value),
    optionsOut: () => optionsOut(),
    torchListFor: (client) => torchListFor(client),
    syncTorches: (force) => syncTorches(force),
    shelfView: (client) => shelfView(client),
    slotsFor: (client) => slotsFor(client),
    recordFor: (record, seat) => recordFor(record, seat),
    addChat: (entry) => addChat(entry),
    sendMaps: (only) => sendMaps(only),
    syncSeatExplored: (ws, client, view) => syncSeatExplored(ws, client, view),
    onChange,
  });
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
    shelfChanged,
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
    batchRecords: (fn) => batchRecords(fn),
    send,
    onChange,
  });
  const { cleanSlot, cleanSlots, quickSlots, slotsFor } = createQuickSlots({
    saved, clearKey,
  });
  const { bookContents, bookEdits, setBookPage, pageFor, searchBook, findInBooks, contentsFor, setBookContents } = createBookPages({
    saved, onChange, books, clients, shelf, canRead, cleanSlot, seatOf, send, getRecords: () => records,
  });
  let bookFixFlags = cleanBookFixFlags(saved.bookFixFlags);
  function setBookFixFlag(change) {
    bookFixFlags = toggleBookFixFlag(bookFixFlags, change);
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "book-fix-flags", flags: bookFixFlags });
    onChange("table");
    return bookFixFlags;
  }
  function resolveWritableBook(given) {
    if (!books) throw new Error("There are no books here.");
    const wanted = String(given ?? "").trim();
    const info =
      books.info(wanted) ??
      books.list().find((item) => item.id === wanted || item.name === wanted || item.title === wanted || String(item.name || "").toLowerCase() === wanted.toLowerCase() || String(item.title || "").toLowerCase() === wanted.toLowerCase());
    if (!info) throw new Error(`No book "${wanted}".`);
    const file = books.file?.(info.id) ?? "";
    return { bookId: info.id, bookInfo: info, bookFile: file };
  }
  function inspectBookFixesFor(given) {
    const { bookId, bookInfo, bookFile } = resolveWritableBook(given);
    return inspectBookFixes({ bookId, bookFile, bookInfo, mapState: map.rawState(), bookEdits, records, flags: bookFixFlags });
  }
  function applyBookFixesFor(given, selection) {
    const { bookId, bookInfo, bookFile } = resolveWritableBook(given);
    const result = applyBookFixes({
      bookId,
      bookFile,
      bookInfo,
      selection,
      mapState: map.rawState(),
      bookEdits,
      records,
      flags: bookFixFlags,
      onClearPageEdit: (bId, pId) => {
        bookEdits.delete(`${bId}|${pId}`);
        for (const [ws, client] of clients) if (client.joined && canRead(client, bId)) send(ws, { type: "book-page-edited", book: bId, page: pId });
      },
    });
    bookFixFlags = result.flags;
    books.refresh?.();
    for (const [ws, client] of clients) {
      if (client.role === "dm") send(ws, { type: "book-fix-flags", flags: bookFixFlags });
      send(ws, { type: "books", ...shelfView(client) });
    }
    broadcast({ type: "content-refreshed", at: Date.now() });
    if (result.mapsUpdated > 0) sendMaps();
    onChange("table");
    onChange("bookText");
    return result;
  }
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
  // Uses an optional per-tick index during sendMaps() fan-out so 12+ player broadcasts stay O(1) per token.
  let combatIndex = null;
  const buildCombatIndex = () => {
    const byToken = new Map();
    const byRecord = new Map();
    const activeId = combat.active();
    for (const item of combat.entries()) {
      if (item.tokenId && !byToken.has(item.tokenId)) byToken.set(item.tokenId, item);
      if (item.recordId && !byRecord.has(item.recordId)) byRecord.set(item.recordId, item);
    }
    return { byToken, byRecord, activeId };
  };
  const combatForToken = (tokenId, recordId = "") => {
    const idx = combatIndex;
    const entry = idx
      ? (idx.byToken.get(tokenId) ?? (recordId && records.get(recordId)?.type === "character" ? idx.byRecord.get(recordId) : null))
      : (combat.entries().find((item) => item.tokenId === tokenId) ??
        (recordId && records.get(recordId)?.type === "character"
          ? combat.entries().find((item) => item.recordId === recordId)
          : null));
    if (!entry) return null;
    const concentrating = entry.recordId && records.get(entry.recordId)?.type === "character" ? String(records.get(entry.recordId)?.data?.concentration ?? "").trim() : String(entry.concentration ?? "").trim();
    const activeId = idx ? idx.activeId : combat.active();
    const vit = combat.vitals ? combat.vitals(entry) : null;
    return { health: combat.health(entry), active: activeId === entry.id, effects: entry.effects, ...(concentrating ? { concentrating } : {}), ...(vit && vit.temp > 0 ? { temp: vit.temp, maxHp: vit.hp } : {}) };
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
  let testRun = null;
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
  const mapOf = (client) => (client.role === "dm" ? (testing && testRun ? testRun.map : gmMap()) : map);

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
    // Game time moved on: effects with a duration count it down on the tracker and on tokens out of the fight first
    // so timed light effects emit their canonical ruleset burnout messages, then live torch clocks advance in sync.
    const rounds = combat.passTime(minutes);
    if (rounds > 0) {
      for (const token of map.tokensWithEffects()) map.setEffectsOn(token, combat.tickList(token.effects ?? [], rounds, token));
    }
    if (typeof advanceTorches === "function") advanceTorches(minutes);
    if (rounds <= 0) return;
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
    revealChat,
    rerollChat,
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
    getGmMap: () => gmMap(),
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
    getGmMap: () => gmMap(),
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
    getGmMap: () => gmMap(),
    getCombat: () => combat,
    getSoundTriggers,
    getAgentHandle: () => agentHandle,
    getSciFiContext: () => ({ ruleset, theme: getOptions?.()?.theme ?? "", name: saved?.name ?? "" }),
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
  // The play test: an isolated disposable copy of the active scene (electron/table/playtest.cjs)
  // so testing player vision, lights, and scene ambient never mutates live campaign state.
  function setPlaytest(on, at, input = {}) {
    if (!on) {
      testing = false;
      testRun = null;
      return;
    }
    const base = gmMap();
    if (!base.scene()) throw new Error("Open an image first.");
    if (!testing || !testRun || testRun.map.scene()?.id !== base.scene()?.id) {
      testRun = require("./table/playtest.cjs").createPlaytest(base, {
        ruleset,
        records,
        onChange: () => sendMaps(),
        hasArt: (id) => tokenArt.has(id),
        isVideoArt: (id) => String(tokenArt.get(id)?.mime ?? "").startsWith("video/"),
        hasPicture: (id) => Boolean(art && art.has(id)),
        artFor: (data) => artForCharacter(data),
        creatureArtFor: (record) => (art?.creature ? art.creature(record, record.id, "token") : null),
        artIds: () => (art ? art.list().map((item) => item.id) : []),
        hasTile: (id) => Boolean(tiles && tiles.has(id)),
        colorOf: (name) => tokenColorOf(name),
        tableOptions: () => ({ ...getOptions(), partyVision: false }),
        clockNow: () => (calendar ? calendar.clock() : null),
      });
      testing = true;
    }
    const patch = {
      ...(at ? { at } : {}),
      ...(typeof input?.lamp === "string" ? { lamp: input.lamp } : {}),
      ...(input?.vision !== undefined ? { vision: Number(input.vision) } : {}),
      ...(typeof input?.ambient === "string" ? { ambient: input.ambient } : {}),
      ...(input?.place === true ? { place: true } : {}),
    };
    testRun.configure(patch);
    // If turned on without clicking to place yet and no place-mode requested, keep controls ready.
    if (!testRun.controls.id && !at && input?.place !== true && !Object.keys(patch).length) {
      const sc = testRun.map.scene();
      testRun.configure({ at: { x: Math.round((sc?.width ?? 1000) / 2), y: Math.round((sc?.height ?? 1000) / 2) } });
    }
  }
  const { torchClocks, torchListFor, sendTorches, syncTorches, advanceTorches, torchAction, lightPresetOf, persistedTorches } = createTorchTimers({
    saved, hiddenFor, clients, map, prep, combat, effects, records, bookkeeping, sendCombat, sendMaps, addChat, send, getOptions,
  });
  const torchInterval = setInterval(() => {
    if (clients.size === 0 && torchClocks.size === 0) return;
    syncTorches(false);
  }, 1000);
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
      combatIndex = buildCombatIndex();
      const mapTickCache = new Map();
      const prepTickCache = new Map();
      const pendingExplored = [];
      const opts = getOptions();
      const remembers = opts.tokenFog !== "off";
      try {
        // Pass 1: send map views and finish merging every player's own newly seen polygons
        // BEFORE sending explored fog, so every seat in Party Vision sees the exact same snapshot.
        for (const [ws, client] of clients) {
          if (targets && !targets.has(ws)) continue;
          if (client.role !== "dm") {
            const hidden = hiddenFor(client);
            const view = hidden ? emptyView() : map.viewFor(seatOf(client), client.assetToken, mapTickCache);
            sendMapView(ws, client, view);
            const ownVision = view.ownVision ?? view.vision;
            if (!hidden && remembers && ownVision && map.explore(client.name, ownVision)) explored = true;
            if (!hidden) pendingExplored.push([ws, client, map, remembers ? (opts.partyVision ? "*" : client.name) : null]);
            continue;
          }
          const working = testing && testRun ? testRun.map : gmMap();
          const tickCache = working === prep ? prepTickCache : working === map ? mapTickCache : new Map();
          const view = working.viewFor(testing && testRun ? testRun.seat : previewing ? previewSeat() : seatOf(client), client.assetToken, tickCache);
          sendMapView(ws, client, {
            ...view,
            prep: gmMap() === prep ? prep.scene()?.id ?? null : null,
            testing,
            ...(testing && testRun ? { test: { ...testRun.controls } } : {}),
            previewing,
            previewAs: previewing ? previewAs : "",
            previewTokenId: previewing ? previewTokenId : "",
            sceneHidden: sceneHiddenNow(),
          });
          // The GM's player vision preview shows every player's explored areas together (or that token/player's alone).
          const exploredKey = previewing ? (previewTokenId ? (working.tokens().find((t) => t.id === previewTokenId)?.owner || "") : previewAs || "*") : null;
          pendingExplored.push([ws, client, working, exploredKey]);
        }
        // Pass 2: deliver deduplicated (and incremental where possible) explored fog updates.
        for (const [ws, client, working, who] of pendingExplored) {
          sendExplored(ws, client, working, who);
        }
      } finally {
        combatIndex = null;
      }
      if (explored) onChange("table");
    });
  }
  // Initialize a joining player's explored fog without sending a duplicate full map frame.
  function syncSeatExplored(ws, client, view) {
    if (!client || client.role === "dm" || hiddenFor(client)) return;
    const opts = getOptions();
    const remembers = opts.tokenFog !== "off";
    const ownVision = view?.ownVision ?? view?.vision;
    if (remembers && ownVision && map.explore(client.name, ownVision)) onChange("table");
    sendExplored(ws, client, map, remembers ? (opts.partyVision ? "*" : client.name) : null);
  }
  // A seat's explored areas of the scene, sent when they change (not with every map).
  // Uses incremental append frames when only new polygons were added to the same scene/target.
  function sendExplored(ws, client, working, who) {
    const sceneId = working.scene()?.id ?? null;
    const target = who === null ? `${sceneId}|none` : `${sceneId}|${who}`;
    const key = who === null ? `${sceneId}|none` : `${sceneId}|${who}|${working.exploredVersion(who)}`;
    if (client.exploredKey === key) return;
    client.exploredKey = key;
    if (who === null) {
      client.exploredTarget = target;
      client.exploredSnapshot = [];
      send(ws, { type: "explored", sceneId, polygons: [] });
      return;
    }
    const allPolys = working.exploredFor(who);
    const prev = client.exploredTarget === target && Array.isArray(client.exploredSnapshot) ? client.exploredSnapshot : null;
    if (prev && prev.length > 0 && allPolys.length > prev.length && prev.every((poly, idx) => allPolys[idx] === poly)) {
      const added = allPolys.slice(prev.length);
      client.exploredSnapshot = allPolys.slice();
      send(ws, { type: "explored", sceneId, append: true, polygons: added });
      return;
    }
    client.exploredTarget = target;
    client.exploredSnapshot = allPolys.slice();
    send(ws, { type: "explored", sceneId, polygons: allPolys });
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

  // Suppress per-record WebSocket fan-out during bulk book activation/deactivation so records are sent once.
  let recordBatchDepth = 0;
  function batchRecords(fn) {
    recordBatchDepth += 1;
    try {
      return fn();
    } finally {
      recordBatchDepth -= 1;
    }
  }

  // Each seat hears only about records it may see. A record that stops being
  // visible to a seat is removed from that seat.
  records.subscribe(({ kind, record, before }) => {
    if (recordBatchDepth === 0) {
      for (const [ws, client] of clients) {
        const seat = seatOf(client);
        const sees = kind === "upsert" && records.seenBy(record, seat);
        if (sees) send(ws, { type: "record", record: recordFor(record, seat) });
        else if ((before && records.seenBy(before, seat)) || kind === "delete") send(ws, { type: "record-gone", id: record.id });
      }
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
    studioPicture, ownMaps, playerArt, hiddenFor, clients, lingering, theater, tokenArt, shelf, activeBookId, seesImage,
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
    setTesting: (v) => {
      testing = Boolean(v);
      if (!testing) testRun = null;
    },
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
    kritApprovalUpdate(id, patch) {
      const line = [...chat].reverse().find((item) => item.kritApproval?.id === id);
      if (!line) return;
      line.kritApproval = { ...line.kritApproval, ...patch };
      for (const [ws, client] of clients) {
        if (client.role !== "dm") continue;
        send(ws, { type: "krit-approval", id, approval: line.kritApproval });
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
    // A record's own picture, campaign image ("@own"), or book picture as a module export takes it.
    pictureForExport(reference, source = "") {
      const raw = String(reference ?? "").trim();
      if (!raw) return null;
      const isOwn = source === "@own" || raw.startsWith("@own|");
      const id = raw.startsWith("@own|") ? raw.slice(5) : raw;
      if (isOwn) {
        const full = ownMapFile(id);
        if (full && fs.existsSync(full)) {
          try {
            return { bytes: new Uint8Array(fs.readFileSync(full)), ext: (path.extname(id) || ".png").toLowerCase() };
          } catch {
            return null;
          }
        }
        if (art?.has?.(id)) {
          const file = art.file(id);
          try {
            const bytes = file ? (file.read ? file.read() : fs.readFileSync(file.path)) : null;
            return bytes ? { bytes: new Uint8Array(bytes), ext: (path.extname(id) || ".png").toLowerCase() } : null;
          } catch {
            return null;
          }
        }
        return null;
      }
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
      if (source && books?.picture) {
        const direct = books.picture(source, id);
        if (direct?.bytes) return { bytes: new Uint8Array(direct.bytes), ext: (path.extname(id.split("@")[0]) || ".png").toLowerCase() };
      }
      const found = modulePicture(id, source);
      return found ? { bytes: new Uint8Array(found.bytes), ext: (path.extname(id.split("@")[0]) || ".png").toLowerCase() } : null;
    },
    // The campaign's authored Campaign Book ("__campaign__") for .kpack export.
    campaignBookForExport() {
      const chapters = bookContents.get("__campaign__") ?? [];
      const pages = {};
      for (const [key, page] of bookEdits) {
        if (key.startsWith("__campaign__|")) pages[key.slice("__campaign__|".length)] = page;
      }
      return { chapters, pages };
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
    chat, sessions, thisSession, sessionStore, onChange,
  });
  const { startVote, openReady, startReadyCheck, answerReady, endReadyCheck, castVote } = createVotes({
    onChange, clients, chat, sameName, addChat, broadcast,
  });

  const { handleMessage } = createWsDispatch({
    ruleset,
    clients,
    bans,
    accounts,
    prefs,
    prefsKey,
    clearKey,
    chatCleared,
    quickSlots,
    cleanSlot,
    cleanSlots,
    itemReceipts,
    records,
    dice,
    modifiers,
    actRoll,
    map,
    combat,
    calendar,
    clocks,
    audio,
    bookkeeping,
    getOptions,
    getAgentHandle: () => agentHandle,
    seatOf,
    speaksAs,
    tokenColorOf,
    send,
    broadcast,
    sendMaps,
    syncTorches,
    onChange,
    setBookContents,
    setBookPage,
    setBookSound,
    setBookFixFlag,
    inspectBookFixesFor,
    applyBookFixesFor,
    moduleSet,
    activateBook,
    shareBook,
    showImage,
    hideImage,
    requireActiveBook,
    bookOfPath,
    books,
    canRead,
    campaignArtUsed,
    accountAction,
    characterOwner,
    takeCharacter,
    applyTheaterAction,
    emitCombatVfx,
    readAloud,
    sharedText,
    understoodBy,
    addChat,
    revealChat,
    rerollChat,
    setOptions,
    torchAction,
    manualOf,
    withManual,
    rollDice,
    promptRoll,
    setPackTrigger,
    setTriggers,
    kick,
    unban,
    presenceOf,
    setPresence,
    ring,
    pullView,
    sessionLog,
    startVote,
    castVote,
    startReadyCheck,
    answerReady,
    endReadyCheck,
    handleMapMessage,
    handleCombatMessage,
  });
  attachWebSocket(wss, handleMessage);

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
        torches: persistedTorches(),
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
        bookFixFlags,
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
      clearInterval(torchInterval);
      stopCombatTimers();
      // The sitting's chat into the Session Log's archive.
      try {
        archiveSession();
      } catch {
        /* the log stays in the campaign's chat as far as it goes */
      }
      stopSessions();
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
