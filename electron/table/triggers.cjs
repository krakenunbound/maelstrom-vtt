// Table options, ruleset house rules (Game Settings / SIEGE derivation), and sound triggers.
const { cleanTriggers } = require("../soundTriggers.cjs");
const { defaultTriggers, mendTriggers, energyTriggers, spellTriggers, TRIGGERS_VERSION } = require("../soundCatalog.cjs");
const { siege, siegeLibrary } = require("../siege.cjs");
const { TOWER_STYLES, savedOptions } = require("./options.cjs");

function createTableTriggers(ctx) {
  const {
    GM_SEAT,
    saved,
    ruleset,
    decals,
    wallpapers,
    gmIcons,
    towers,
    sounds,
    clients,
    getRecords,
    rulesetManifest,
    cleanSlot,
    getBookkeepingApi,
    getTorchClocks,
    syncTorches,
    resetTurnTimer,
    sendMaps,
    sendParty,
    sendCombat,
    addChat,
    send,
    broadcast,
    onChange,
  } = ctx;

  // A table always opens unpaused.
  // A game defined by its books that rolls initiative a side (BECMI) starts the table that way; the GM may change it.
  const sideInit = (() => {
    try {
      const game = require("../packGame.cjs").gameNamed(ruleset);
      const bySide = game?.profile === "custom" ? game.combat?.initiative?.bySide : game?.initiative?.bySide;
      return bySide ? { initGroup: "sides" } : {};
    } catch {
      return {};
    }
  })();
  let options = savedOptions({ ...sideInit, ...(saved.options && typeof saved.options === "object" ? saved.options : {}), paused: false });

  // The chat's sound triggers, and what plays under the game (ambience loops
  // and music), for every seat; saved with the campaign.
  let soundTriggers = (saved.soundTriggersVersion === TRIGGERS_VERSION && cleanTriggers(saved.soundTriggers)) || defaultTriggers();
  // A campaign saved before doors were a trigger gets the doors' one (on), once, kept with the GM's own triggers.
  if (!saved.soundTriggersDoors && !soundTriggers.some((item) => item.on === "door")) soundTriggers.push(...defaultTriggers().filter((item) => item.on === "door"));
  // A campaign saved before the greatsword, hand axe and hobgoblin fix gets it once, its own edited triggers kept.
  if (!saved.soundTriggersMended) soundTriggers = mendTriggers(soundTriggers);
  // A campaign saved before the blaster and laser triggers gets them once, in their places among its own.
  if (!saved.soundTriggersEnergy) soundTriggers = energyTriggers(soundTriggers);
  // A campaign saved before the spells' crit and fumble triggers and Arcane's hit gets them once, in their places.
  if (!saved.soundTriggersSpells) soundTriggers = spellTriggers(soundTriggers);

  // The sound packs' own triggers (each pack's triggers.json, read where the pack lies: a pack taken out takes its
  // rules with it): only the GM's on/off for each is kept with the campaign, by the rule's id ("pack:<pack>:<id>").
  const packSwitches = new Map(
    Object.entries(saved.soundPackTriggers && typeof saved.soundPackTriggers === "object" ? saved.soundPackTriggers : {})
      .filter(([id, on]) => id.startsWith("pack:") && typeof on === "boolean")
      .slice(0, 2000),
  );

  // The game's options (its manifest's house rules, C&C's SiegeCore options: shared/rulesets/gameOptions.mjs).
  const gameOptionsLib = () => require("../../shared/rulesets/gameOptions.mjs");

  function gameOptionsNow() {
    try {
      return gameOptionsLib().gameOptionsFor(rulesetManifest());
    } catch {
      return [];
    }
  }

  // An option as the rules use it: the GM's choice, else (kept in the Game Settings record) the book's, else its default.
  function houseRule(key) {
    const item = gameOptionsNow().find((entry) => entry.key === key);
    if (!item) return undefined;
    let chosen = options.rules?.[key];
    if (chosen === undefined && item.store === "siegegame") chosen = getRecords().list({ type: "siegegame" })[0]?.data?.options?.[key];
    return gameOptionsLib().optionValue(item, chosen);
  }

  // The options as seats are sent them: with the values of those kept in the Game Settings record (a book's, which
  // a player may not be sent), so every seat's Game options shows what the rules use.
  function optionsOut() {
    const kept = gameOptionsNow().filter((item) => item.store === "siegegame");
    return kept.length ? { ...options, gameValues: Object.fromEntries(kept.map((item) => [item.key, houseRule(item.key)])) } : options;
  }

  // Options a C&C sheet is worked out by (its armor class, attack attributes, level from several classes): every
  // C&C character worked out again by the SIEGE rules with the options now in force.
  async function rederiveSiege() {
    const records = getRecords();
    const { engine } = await siege();
    const { ofGame } = require("../../shared/rulesets/registry.mjs");
    const game = siegeLibrary(records).game;
    for (const record of records.list({ type: "character" })) {
      if (!ofGame(record, "cnc")) continue;
      const fresh = engine.derive(structuredClone(record.data), game);
      if (JSON.stringify(fresh) !== JSON.stringify(record.data)) records.update(record.id, { data: fresh }, GM_SEAT, { replace: true });
    }
  }

  // The GM's choices of the options kept in the Game Settings record (C&C's), written into every such record (a
  // book's, read again by a newer reader, gets them back); with none, a record of the campaign's own holds them
  // (taken away again once a book brings its Game Settings).
  function applyGameStores() {
    const kept = gameOptionsNow().filter((item) => item.store === "siegegame");
    if (!kept.length) return;
    const chosen = {};
    for (const item of kept) {
      if (options.rules?.[item.key] === undefined) continue;
      try {
        chosen[item.key] = String(gameOptionsLib().cleanChoice(item, options.rules[item.key]));
      } catch {
        /* a value it does not take: the book's (or the default) stays */
      }
    }
    const records = getRecords();
    const games = records.list({ type: "siegegame" });
    const own = games.filter((record) => record.data?.gameOptionsOnly);
    const books = games.filter((record) => !record.data?.gameOptionsOnly);
    if (books.length) for (const record of own) records.remove(record.id, GM_SEAT);
    if (!Object.keys(chosen).length) return;
    const targets = books.length ? books : own;
    let changed = false;
    for (const record of targets) {
      if (!Object.entries(chosen).some(([key, value]) => String(record.data?.options?.[key] ?? "") !== value)) continue;
      records.update(record.id, { data: { options: chosen } }, GM_SEAT);
      changed = true;
    }
    if (!targets.length) {
      records.create({ type: "siegegame", name: "Game options", visibility: "all", data: { gameOptionsOnly: true, options: chosen } }, GM_SEAT);
      changed = true;
    }
    if (changed) void rederiveSiege().catch(() => undefined);
  }

  function setOptions(patch) {
    const next = patch && typeof patch === "object" ? patch : {};
    // House rules change one at a time: only the keys sent (two quick clicks never undo each other).
    // A game option of this game is held to its kind (a number in its range, a select one of its choices); a value
    // it does not take is dropped (the option keeps what it had).
    if (next.rules && typeof next.rules === "object" && !Array.isArray(next.rules)) {
      const known = new Map(gameOptionsNow().map((item) => [item.key, item]));
      const cleaned = {};
      for (const [key, value] of Object.entries(next.rules)) {
        try {
          cleaned[key] = known.has(key) ? gameOptionsLib().cleanChoice(known.get(key), value) : value;
        } catch {
          /* not one of its choices */
        }
      }
      next.rules = { ...(options.rules ?? {}), ...cleaned };
    }
    if (next.decal !== undefined && !(next.decal === "" || next.decal === "kraken" || (decals && decals.has(String(next.decal))))) throw new Error(`No decal "${next.decal}".`);
    if (next.wallpaper !== undefined && !(next.wallpaper === "" || (wallpapers && wallpapers.has(String(next.wallpaper))))) throw new Error(`No wallpaper "${next.wallpaper}".`);
    if (next.gmIcon !== undefined && !(next.gmIcon === "" || (gmIcons && gmIcons.has(String(next.gmIcon))))) throw new Error(`No GM icon "${next.gmIcon}".`);
    if (next.towerStyle !== undefined && !(TOWER_STYLES.includes(String(next.towerStyle)) || (towers && towers.has(String(next.towerStyle))))) throw new Error(`No dice tower look "${next.towerStyle}" (${TOWER_STYLES.join(", ")}, or a picture in the towers folder).`);
    if (next.motd !== undefined) next.motd = { text: String(next.motd?.text ?? "").slice(0, 8000), links: (Array.isArray(next.motd?.links) ? next.motd.links : []).map(cleanSlot).filter(Boolean).slice(0, 40) };
    const wasPaused = options.paused;
    const wasBooks = options.bookkeeping;
    options = savedOptions({ ...options, ...next, ...(next.bookkeeping && typeof next.bookkeeping === "object" ? { bookkeeping: { ...options.bookkeeping, ...next.bookkeeping } } : {}), ...(next.combatVfx && typeof next.combatVfx === "object" ? { combatVfx: { ...options.combatVfx, ...next.combatVfx, categories: { ...(options.combatVfx?.categories ?? {}), ...(next.combatVfx.categories ?? {}) } } } : {}), ...(next.wizard35 && typeof next.wizard35 === "object" ? { wizard35: { ...options.wizard35, ...next.wizard35 } } : {}), ...(next.wizard2e && typeof next.wizard2e === "object" ? { wizard2e: { ...options.wizard2e, ...next.wizard2e } } : {}), ...(next.wizardCc && typeof next.wizardCc === "object" ? { wizardCc: { ...options.wizardCc, ...next.wizardCc } } : {}), ...(next.wizard5e && typeof next.wizard5e === "object" ? { wizard5e: { ...options.wizard5e, ...next.wizard5e } } : {}), ...(next.wizardBf && typeof next.wizardBf === "object" ? { wizardBf: { ...options.wizardBf, ...next.wizardBf } } : {}) });
    broadcast({ type: "options", options: optionsOut() });
    if (options.paused !== wasPaused) addChat({ id: "table", from: "Table", text: options.paused ? "The GM has paused the game." : "The game goes on.", at: Date.now(), kind: "story" });
    onChange("options");
    // What tokens show (names, health) and how distance counts are in each seat's map.
    if (["diagonal", "healthNpc", "healthPc", "healthGm", "names", "effectsGm", "effectsNpc", "effectsPc", "partyVision", "tokenFog", "woundCategories", "healthColors"].some((key) => key in next)) sendMaps();
    // What players see on the party sheet (FG's PSMN, PSIN): every seat's view again.
    if (["partyDetails", "partyCarried"].some((key) => key in next)) sendParty();
    // A bookkeeping switch changed: the load's effects (and the games whose rules count the load) follow.
    const bookkeepingApi = getBookkeepingApi();
    if ("bookkeeping" in next && bookkeepingApi) void bookkeepingApi.switched(wasBooks, options.bookkeeping).catch(() => undefined);
    // What the tracker shows players of the creatures' health and turn order follows the same options.
    if (["healthNpc", "healthPc", "skipDead", "ctHealthPc", "ctHealthNpc", "turnOrder", "woundCategories", "healthColors"].some((key) => key in next)) sendCombat();
    // A game option kept in the Game Settings record (C&C's SIEGE options): written there, where its rules read it.
    if ("rules" in next) applyGameStores();
    // The turn timer set or changed, or the game paused or going on again: the turn now running starts its count
    // again, on every seat.
    if (["turnTimer", "turnTimerEnd"].some((key) => key in next) || (options.turnTimer && options.paused !== wasPaused)) {
      resetTurnTimer();
      sendCombat();
    }
    if ("torchTimer" in next || options.paused !== wasPaused) {
      if ("torchTimer" in next) getTorchClocks().clear();
      syncTorches(true);
    }
    return options;
  }

  // The packs' triggers, each on or off as the GM switched it (else as its pack has it).
  function packTriggers() {
    const list = sounds?.packTriggers?.() ?? [];
    return list.map((item) => (packSwitches.has(item.id) ? { ...item, enabled: packSwitches.get(item.id) } : item));
  }

  function tellTriggers() {
    const packs = packTriggers();
    for (const [ws, client] of clients) if (client.role === "dm") send(ws, { type: "sound-triggers", triggers: soundTriggers, packTriggers: packs });
  }

  function setTriggers(list) {
    const cleaned = list === "default" ? defaultTriggers() : cleanTriggers(list);
    if (!cleaned) throw new Error("Triggers are a list.");
    soundTriggers = cleaned;
    tellTriggers();
    onChange("table");
    return soundTriggers;
  }

  // What plays a chat line: the packs' triggers first (a pack's rule names its own sounds; the defaults end in rules
  // that fit any attack or damage, which would always win), then the GM's.
  function triggersNow() {
    return [...packTriggers(), ...soundTriggers];
  }

  function setPackTrigger(id, enabled) {
    const wanted = String(id ?? "");
    if (!packTriggers().some((item) => item.id === wanted)) throw new Error(`No sound pack has a trigger "${wanted}".`);
    packSwitches.set(wanted, enabled !== false);
    tellTriggers();
    onChange("table");
    return packTriggers();
  }

  return {
    getOptions: () => options,
    getSoundTriggers: () => soundTriggers,
    getPackSwitches: () => packSwitches,
    optionsOut,
    gameOptionsNow,
    houseRule,
    applyGameStores,
    setOptions,
    setTriggers,
    packTriggers,
    triggersNow,
    setPackTrigger,
  };
}

module.exports = { createTableTriggers };
