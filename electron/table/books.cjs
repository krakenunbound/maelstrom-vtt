// Book shelf, module activation, module sets, shared images/handouts, book sounds, and deferred record loading.
const path = require("path");
const crypto = require("crypto");
const { settingCalendar } = require("../../shared/calendars.mjs");
const { importModule, prepareModule } = require("../importers/fgModule.cjs");
const { fitsRuleset } = require("../books.cjs");
const { text, num } = require("./values.cjs");

function createTableBooks(ctx) {
  const {
    GM_SEAT,
    saved,
    books,
    sounds,
    ruleset,
    prefs,
    clients,
    sameName,
    getRecords,
    getCalendar,
    getStopped,
    recordFor,
    seatOf,
    ownMapFile,
    applyGameStores,
    batchRecords = (fn) => fn(),
    send,
    onChange,
  } = ctx;

  // Books (FG's Library): the modules that fit the campaign's ruleset; those
  // the GM has made active for this campaign (FG's Activation); of those, the
  // ones the players may read (shared); and the pictures and maps shown to
  // them (FG's shared images, a tab each).
  const ids = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === "string").slice(0, 300) : []);
  const shelf = {
    active: new Set(ids(saved.books?.active)),
    shared: new Set(ids(saved.books?.shared)),
    // Auto-loaded built-in guides the GM explicitly deactivated in this campaign.
    dismissed: new Set(ids(saved.books?.dismissed)),
    // The reader each active book's records were read with (fgModule's converterVersion): another reader reads them again.
    readWith: saved.books?.readWith && typeof saved.books.readWith === "object" ? Object.fromEntries(Object.entries(saved.books.readWith).filter(([, value]) => typeof value === "string").slice(0, 400)) : {},
    images: Array.isArray(saved.books?.images)
      ? saved.books.images.filter((item) => item && typeof item.book === "string" && typeof item.file === "string").slice(-40).map((item) => ({ id: text(item.id, "").slice(0, 40), book: item.book, file: item.file, name: text(item.name, "Picture").slice(0, 120), at: num(item.at, 0), ...(Array.isArray(item.to) && item.to.length ? { to: item.to.map((name) => text(name, "").slice(0, 24)).filter(Boolean).slice(0, 32) } : {}) }))
      : [],
  };

  // Sounds the GM keeps in the books, as FG's sound links in the story: a
  // sound bound to one of the book's own sound links, and sounds dropped in
  // between its paragraphs. By "<book>|<page>"; the GM's alone.
  const bookSounds = new Map(Object.entries(saved.bookSounds && typeof saved.bookSounds === "object" ? saved.bookSounds : {}).slice(0, 2000));
  const soundRef = (raw) => {
    const id = text(raw?.sound, "").slice(0, 300);
    const kind = ["oneshots", "sfx", "ambience", "music"].includes(raw?.kind) ? raw.kind : id.split("/")[0];
    if (!id || !["oneshots", "sfx", "ambience", "music"].includes(kind)) throw new Error("Which sound?");
    return { sound: id, kind, label: text(raw?.label, "").slice(0, 80) || id.split("/").pop() };
  };
  function setBookSound(change) {
    const key = `${text(change?.book, "").slice(0, 200)}|${text(change?.page, "").slice(0, 120)}`;
    const here = bookSounds.get(key) ?? { links: {}, blocks: [] };
    const action = change?.action;
    if (action === "bind") here.links = { ...here.links, [text(change.key, "").slice(0, 300)]: soundRef(change) };
    else if (action === "unbind") {
      const { [text(change.key, "")]: gone, ...rest } = here.links;
      here.links = rest;
    } else if (action === "add") {
      const block = Math.max(-1, Math.min(500, Math.round(num(change.block, -1))));
      here.blocks = [...here.blocks, { ...soundRef(change), block, id: crypto.randomBytes(5).toString("hex") }].slice(-60);
    } else if (action === "remove") here.blocks = here.blocks.filter((item) => item.id !== change.id);
    else throw new Error("bind, unbind, add or remove.");
    if (Object.keys(here.links).length === 0 && here.blocks.length === 0) bookSounds.delete(key);
    else bookSounds.set(key, here);
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "book-sounds", sounds: Object.fromEntries(bookSounds) });
    onChange("table");
    return here;
  }

  // A book's maps, pictures and records are opened only when it is active in
  // this campaign (FG: a module's content is there once it is loaded). The
  // book named by its id, name, title or file.
  function activeBookId(given) {
    const wanted = String(given ?? "").trim();
    if (!books || !wanted) return null;
    const direct = books.info(wanted);
    const found = direct ?? books.list().find((item) => books.file?.(item.id) === wanted || path.basename(String(books.file?.(item.id) ?? "")) === path.basename(wanted));
    return found && shelf.active.has(found.id) ? found.id : null;
  }
  function requireActiveBook(given) {
    // A table with no shelf (a test's bare server) has no active books to judge by.
    if (!books || activeBookId(given)) return;
    if (!String(given ?? "").trim()) throw new Error("Which book? Give the module's name (or a record path ending @ its book).");
    const named = books?.info(String(given ?? ""))?.title ?? String(given ?? "").split(/[\\/]/).pop();
    throw new Error(`${named || "That book"} is not active in this campaign: make it active in Modules first.`);
  }
  // A record path's book (npc.goblin@C&C Monsters & Treasure).
  const bookOfPath = (fgPath) => String(fgPath ?? "").split("@").slice(1).join("@");
  // A picture shown to some of the players (to: their names) reaches only them.
  const seesImage = (client, item) => !client || client.role === "dm" || !Array.isArray(item.to) || item.to.some((name) => sameName(name, client.name));
  // A player learns only the books shared with them (never which adventure the GM has loaded).
  const shelfView = (client) => ({ active: !client || client.role === "dm" ? [...shelf.active] : [...shelf.active].filter((id) => shelf.shared.has(id)), shared: [...shelf.shared].filter((id) => id === "__campaign__" || shelf.active.has(id)), images: shelf.images.filter((item) => seesImage(client, item)) });
  const fits = (info) => Boolean(info) && fitsRuleset(info, ruleset);
  // Auto-load built-in documentation books (autoLoad: true) for every ruleset unless the GM deactivated them.
  if (books) {
    for (const item of books.list()) {
      if (!item.autoLoad || !fits(item) || shelf.dismissed.has(item.id)) continue;
      if (!shelf.active.has(item.id)) shelf.active.add(item.id);
      if ((item.forPlayers || item.players) && !shelf.shared.has(item.id)) shelf.shared.add(item.id);
    }
  }
  // The GM reads the campaign's active books (plus the virtual Campaign Book "__campaign__");
  // a player reads those the GM opened to them.
  const canRead = (client, book) => {
    if (book === "__campaign__") return client.role === "dm" || shelf.shared.has("__campaign__");
    return client.role === "dm" ? fits(books?.info(book)) && shelf.active.has(books?.info(book)?.id ?? book) : shelf.active.has(book) && shelf.shared.has(book);
  };
  // A seat's shelf: the GM's, every module that fits (with whether it is
  // active and shared); a player's, the active books shared with them.
  const shelfFor = (client) =>
    (books ? books.list() : [])
      .filter((item) => fits(item) && (client.role === "dm" || canRead(client, item.id)))
      .map((item) => ({ ...item, active: shelf.active.has(item.id), shared: shelf.active.has(item.id) && shelf.shared.has(item.id) }));
  const canSeePicture = (client, book, file) => {
    const records = getRecords();
    // A picture named from another module ("<file>@<module>") needs that module shared too.
    if (shelf.images.some((item) => item.book === book && item.file === file && seesImage(client, item))) return true;
    // A picture that is a page of a story shared with this seat (the campaign's story records).
    if (client.role !== "dm" && records.list({ type: "story", seat: seatOf(client) }).some((story) => Array.isArray(story.data?.blocks) && story.data.blocks.some((block) => block?.link?.kind === "picture" && block.link.book === book && block.link.file === file))) return true;
    const other = String(file).split("@")[1]?.trim();
    if (other && other !== book && client.role !== "dm" && !canRead(client, other)) return false;
    return canRead(client, book);
  };

  // A book the GM has shared with the players (Modules > Players): its rules records (classes, species, skills,
  // spells, equipment...) are theirs to see, to make and play their characters; a GM's book and an adventure stay the GM's.
  let shelfVersion = 0;
  let sharedNames = { ver: -1, names: new Set() };
  const bumpShelf = () => {
    shelfVersion += 1;
  };
  const sharedBookNames = () => {
    if (sharedNames.ver !== shelfVersion) {
      const names = new Set();
      for (const id of shelf.shared) {
        if (!shelf.active.has(id)) continue;
        const name = books?.info(id)?.name;
        if (name) names.add(name);
      }
      sharedNames = { ver: shelfVersion, names };
    }
    return sharedNames.names;
  };

  let sharedSent = "";
  function shelfChanged({ forceRecords = false } = {}) {
    const records = getRecords();
    bumpShelf();
    for (const [ws, client] of clients) send(ws, { type: "books", ...shelfView(client) });
    // A book shared with the players, or activated/deactivated in batch: send each seat ONE complete snapshot.
    const sharedNow = [...shelf.shared].filter((id) => shelf.active.has(id)).sort().join("|");
    if (forceRecords || sharedNow !== sharedSent) {
      sharedSent = sharedNow;
      for (const [ws, client] of clients) if (client.joined) send(ws, { type: "records", records: records.list({ seat: seatOf(client) }).map((record) => recordFor(record, seatOf(client))) });
    }
    onChange("books");
  }
  function bookFor(book) {
    const info = books?.info(book);
    if (!info) throw new Error(`No book "${book}".`);
    if (!fits(info)) throw new Error(`${info.title} is for ${info.ruleset || "another game"}, not this campaign's ${ruleset}.`);
    return info;
  }

  // Quests and locations too (small; FG lists an active module's in its Quests and Locations): in the Records
  // window's lists under the book, a quest dropped on the party's XP tab.
  // Also union any custom record types declared by the active pack ruleset's game.json so external packs never lose custom types!
  const BASE_RULES_TYPES = new Set(["siegepackage", "siegepower", "siegegame", "item", "itemtemplate", "npc", "vehicle", "spell", "spelldesc", "spelllists", "pregencharsheet", "cairntable", "fateskill", "fatestunt", "ironmove", "ironasset", "ironoracle", "irondelve", "playbook", "crewtype", "forgedtable", "quest", "location", ...require("../dnd5e.cjs").TYPES_5E]);
  const rulesTypesNow = () => {
    const all = new Set(BASE_RULES_TYPES);
    try {
      const packGame = require("../../shared/rulesets/registry.mjs").rulesetNamed(ruleset)?.packGame;
      if (packGame) {
        const extra = require("../../shared/packgame/custom.mjs").customRecordTypes(packGame);
        for (const t of extra) all.add(t);
      }
    } catch {
      /* registry unavailable */
    }
    return all;
  };
  // Kinds the campaign came to load after a book's records were first loaded (the Item Forge's templates, a book's
  // quests and locations): read once more for a book loaded before, if it has none of them yet (once a run; added to
  // its records, the rest kept).
  const LATER_TYPES = new Set(["itemtemplate", "quest", "location", "spelldesc", "spelllists"]);
  const laterRead = new Set();
  function loadRecords(info) {
    const file = books?.file?.(info.id);
    if (!file) return;
    const RULES_TYPES = rulesTypesNow();
    const records = getRecords();
    const had = records.list({ source: info.name });
    // The reader, and the book as it is on disk: a newer reader, or the pack itself changed since (a creature given
    // its token art in the pack), reads its rules records again.
    let edition = "";
    try {
      const stat = require("node:fs").statSync(file);
      edition = `|${stat.size}-${Math.round(stat.mtimeMs)}`;
    } catch {
      /* not a file: the reader alone */
    }
    const reader = `${require("../importers/fgModule.cjs").converterVersion}${edition}`;
    // Read by an older reader (or never stamped): its rules records are read again whole, so what the reader now
    // makes (a 2014 race's subraces as records) reaches a campaign that made the book active before.
    if (had.length && shelf.readWith[info.id] !== reader) {
      try {
        importModule(records, GM_SEAT, file, { only: new Set([...RULES_TYPES, ...LATER_TYPES]) });
        shelf.readWith[info.id] = reader;
        laterRead.add(info.id);
      } catch {
        /* as below */
      }
      return;
    }
    shelf.readWith[info.id] = reader;
    // An earlier, fuller load: take out what the rules do not use.
    for (const record of had) if (!RULES_TYPES.has(record.type)) records.remove(record.id, GM_SEAT);
    if (had.some((record) => RULES_TYPES.has(record.type))) {
      const missing = new Set([...LATER_TYPES].filter((type) => !had.some((record) => record.type === type)));
      if (missing.size && !laterRead.has(info.id)) {
        laterRead.add(info.id);
        try {
          importModule(records, GM_SEAT, file, { only: missing, keep: true });
        } catch {
          /* as below */
        }
      }
      return;
    }
    try {
      importModule(records, GM_SEAT, file, { only: RULES_TYPES });
    } catch {
      /* a module whose records cannot be read is still a book to read */
    }
  }

  // A book's sounds and music into the GM's sound library for good (bought, they are the GM's to use):
  // music to Music, a loop (ambient, atmosphere) to Ambience, the rest to Effects, each in a folder named
  // for the book (and its own folder in it); the same file is never added twice.
  function keepBookSounds(info) {
    if (!sounds?.keep || !books?.contents || !books?.media) return [];
    let listed = [];
    try {
      listed = (books.contents(info.id).media ?? []).filter((item) => /\.(mp3|ogg|oga|wav|m4a|flac|opus|webm)$/i.test(item.file));
    } catch {
      return [];
    }
    const kept = [];
    for (const item of listed) {
      const found = books.media(info.id, item.file);
      if (!found?.bytes) continue;
      const words = item.file.toLowerCase();
      const kind = item.kind === "Music" || /\bmusic\b/.test(words) ? "music" : /ambien|atmos|loop|background/.test(words) ? "ambience" : "sfx";
      const inner = path.dirname(item.file).split(/[\\/]+/).filter((part) => part && part !== "." && !/^(sounds?|music|audio|ambien\w*|sfx|effects?)$/i.test(part));
      try {
        const done = sounds.keep(kind, [info.title || info.name, ...inner].join("/"), path.basename(item.file), found.bytes);
        if (done) kept.push(done.id);
      } catch {
        /* a sound the library refuses (too big) stays in the book */
      }
    }
    return kept;
  }

  async function activateBook(book, on = true) {
    const info = bookFor(book);
    const records = getRecords();
    const calendar = getCalendar();
    let recordsMutated = false;
    if (on && !shelf.active.has(info.id)) {
      const file = books?.file?.(info.id);
      if (file) await prepareModule(file);
      if (getStopped()) return shelfView();
      shelf.dismissed.delete(info.id);
      shelf.active.add(info.id);
      if (info.forPlayers || info.players) shelf.shared.add(info.id);
      bumpShelf();
      batchRecords(() => {
        loadRecords(info);
        applyGameStores();
      });
      recordsMutated = true;
      keepBookSounds(info);
      // A world's book brings its calendar: Mystara the Thyatian, a Greyhawk book the Common Year.
      const world = settingCalendar(info);
      if (world && calendar.persisted().id !== world) calendar.set({ id: world }, GM_SEAT);
    } else if (!on) {
      shelf.active.delete(info.id);
      shelf.shared.delete(info.id);
      if (info.autoLoad) shelf.dismissed.add(info.id);
      bumpShelf();
      batchRecords(() => {
        for (const record of records.list({ source: info.name })) records.remove(record.id, GM_SEAT);
        applyGameStores();
      });
      recordsMutated = true;
    }
    shelfChanged({ forceRecords: recordsMutated });
    return shelfView();
  }

  // The books already active when the campaign opens have their records too:
  // after the table is open, a book at a time, so Play never waits for them.
  const pendingBooks = [...shelf.active];
  let bookTimer;
  const loadNextBook = async () => {
    if (getStopped()) return;
    const id = pendingBooks.shift();
    if (id === undefined) return;
    const info = books?.info(id);
    if (info && fits(info) && shelf.active.has(id)) {
      const file = books?.file?.(info.id);
      if (file) await prepareModule(file);
      if (getStopped()) return;
      // Deactivated while it waited (or was prepared): its records are not brought back.
      if (shelf.active.has(id)) {
        loadRecords(info);
        applyGameStores();
        // Its sounds kept in the library too (a book made active before the library kept them).
        keepBookSounds(info);
      }
    }
    if (!getStopped() && pendingBooks.length) bookTimer = setTimeout(loadNextBook, 50);
  };
  function startBookLoader() {
    if (pendingBooks.length > 0 && books) bookTimer = setTimeout(loadNextBook, 300);
  }
  function stopBookLoader() {
    clearTimeout(bookTimer);
    pendingBooks.length = 0;
  }

  // FG's module sets (its Modules window's export and import): the books active in this campaign and those shared with
  // the players, kept by name with the GM (any campaign of the game may apply a set); applying one makes active and
  // shares what it names and makes inactive the rest, as FG's import loads and unloads; a book not on this computer is
  // said. list; save (name); apply (name); remove (name).
  async function moduleSet(args = {}) {
    const action = String(args.action ?? "list");
    const sets = prefs.get("@gm").moduleSets ?? {};
    const name = String(args.name ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60);
    const mine = Object.entries(sets).filter(([, set]) => !set.ruleset || set.ruleset === ruleset).map(([setName, set]) => ({ name: setName, active: set.active, shared: set.shared }));
    if (action === "list") return { sets: mine };
    if (!name) throw new Error("Name the set.");
    // A book still on this computer (a campaign may list one active whose file is gone).
    const onShelf = (id) => Boolean(books?.info?.(id));
    if (action === "save") {
      prefs.set("@gm", { moduleSets: { [name]: { ruleset, active: [...shelf.active].filter(onShelf), shared: [...shelf.shared].filter((id) => shelf.active.has(id) && onShelf(id)) } } });
      return { saved: name, active: [...shelf.active].filter(onShelf).length, sets: (await moduleSet({ action: "list" })).sets };
    }
    if (action === "remove") {
      if (!sets[name]) throw new Error(`No set "${name}".`);
      prefs.set("@gm", { moduleSets: { [name]: null } });
      return { removed: name };
    }
    if (action === "apply") {
      const set = sets[name];
      if (!set) throw new Error(`No set "${name}".`);
      const known = (id) => books?.info?.(id) && fits(books.info(id));
      const missing = set.active.filter((id) => !known(id));
      const wanted = set.active.filter(known).map((id) => books.info(id).id);
      for (const id of [...shelf.active]) {
        if (wanted.includes(id)) continue;
        if (onShelf(id)) await activateBook(id, false);
        else {
          // Gone from this computer: it is no longer active.
          shelf.active.delete(id);
          shelf.shared.delete(id);
          bumpShelf();
          shelfChanged();
        }
      }
      for (const id of wanted) if (!shelf.active.has(id)) await activateBook(id, true);
      for (const id of wanted) {
        const share = set.shared.includes(id);
        if (share !== shelf.shared.has(id)) await shareBook(id, share).catch(() => undefined);
      }
      return { applied: name, active: [...shelf.active], shared: [...shelf.shared], missing };
    }
    throw new Error("A module set: list, save, apply or remove.");
  }

  async function shareBook(book, on = true) {
    if (book === "__campaign__") {
      if (on) shelf.shared.add("__campaign__");
      else shelf.shared.delete("__campaign__");
      bumpShelf();
      shelfChanged();
      return shelfView();
    }
    const info = bookFor(book);
    if (on && info.adventure) throw new Error(`${info.title} is an adventure, the GM's alone. Show the players its pictures and maps instead.`);
    if (on && !info.hasBook) throw new Error(`${info.title} has no book to read.`);
    // Made active the whole way (its records, its world's calendar) before it is shared.
    if (on && !shelf.active.has(info.id)) await activateBook(info.id, true);
    if (on) shelf.shared.add(info.id);
    else shelf.shared.delete(info.id);
    bumpShelf();
    shelfChanged();
    return shelfView();
  }

  // to: the players it is shown to (FG's share with one); none, everyone. Shown
  // again to more players, it is theirs too; shown to everyone, it is everyone's.
  function showImage(book, file, name, to) {
    // "@own": one of the campaign's own pictures (a handout the GM added to Images, or a map of the GM's).
    if (book === "@own" ? !ownMapFile(file) : !books?.picture(book, file)) throw new Error(book === "@own" ? "There is no such picture of the campaign's." : "There is no such picture in that book.");
    const names = Array.isArray(to) ? [...new Set(to.map((item) => text(item, "").slice(0, 24)).filter(Boolean))].slice(0, 32) : null;
    const existing = shelf.images.find((item) => item.book === book && item.file === file);
    const shown = existing ?? { id: crypto.randomBytes(6).toString("hex"), book, file: String(file), name: text(name, "Picture").slice(0, 120), at: Date.now() };
    if (!names || !names.length) delete shown.to;
    else if (!existing || Array.isArray(existing.to)) shown.to = [...new Set([...(existing?.to ?? []), ...names])];
    if (!existing) shelf.images = [...shelf.images, shown].slice(-40);
    shelfChanged();
    for (const [ws, client] of clients) if (seesImage(client, shown)) send(ws, { type: "image-shown", id: shown.id });
    return shown;
  }

  function hideImage(id) {
    shelf.images = id === "all" ? [] : shelf.images.filter((item) => item.id !== id);
    shelfChanged();
    return shelfView();
  }

  // The Library reads a book by its id, name or title from the shelf's own file.
  let detachShelf;
  if (books) {
    const bookNamed = (given) => {
      const wanted = String(given ?? "");
      return books.list().find((info) => info.id === wanted || info.name === wanted || info.title === wanted) ?? null;
    };
    detachShelf = require("../library.cjs").useShelf(
      (given) => {
        const found = bookNamed(given);
        return found ? books.file?.(found.id) ?? null : null;
      },
      books.html ? (given, value) => books.html(bookNamed(given)?.id ?? given, value) : null,
    );
  }

  return {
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
    detachShelf: () => detachShelf?.(),
  };
}

module.exports = { createTableBooks };
