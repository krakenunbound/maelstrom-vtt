// Chat privacy, language garbling, unidentified-name masking, typed dice looks, manual dice, prompts, read-aloud, and combat VFX emission.
const crypto = require("crypto");
const { canSee, viewFor, hideNames, RESERVED_NAMES } = require("../records.cjs");
const { soundFor, impactFor } = require("../soundTriggers.cjs");
const { kindOf: modifierKind } = require("../modifiers.cjs");
const { vfxForChat, vfxForSeat } = require("../combatVfx.cjs");
const party = require("../party.cjs");
const languages = require("../../shared/text/languages.mjs");
const { text, num } = require("./values.cjs");
const { diceLook } = require("./dice.cjs");
const { MAX_CHAT, JOIN_CHAT } = require("./chatHistory.cjs");
const { edgeTagged } = require("./permissions.cjs");

// FG's dice by type: a damage roll's dice in its damage type's colours, a creature's in its creature type's (the
// table's typedDice, on by default), over the roller's own set.
const TYPED_DAMAGE = {
  fire: { body: "#b3261e", ink: "#ffd27a", accent: "#ff8a3d", effect: "fire" },
  cold: { body: "#7fbfe6", ink: "#0b2340", accent: "#e6f6ff", effect: "frost" },
  lightning: { body: "#2b2f8f", ink: "#fff27a", accent: "#9fd0ff", effect: "spark" },
  thunder: { body: "#4a5a78", ink: "#e0e8ff", accent: "#9fb4d8", effect: "charge" },
  acid: { body: "#7fc93a", ink: "#132a06", accent: "#d8ff8a", effect: "wisp" },
  poison: { body: "#3f7a2a", ink: "#d6ffb0", accent: "#9ae66e", effect: "wisp" },
  necrotic: { body: "#18181f", ink: "#9bff9b", accent: "#4a6a4a", effect: "shadow" },
  radiant: { body: "#f2d35b", ink: "#5a3b00", accent: "#fff6c8", effect: "holy" },
  force: { body: "#7b3fc4", ink: "#f0e0ff", accent: "#c9a8ff", effect: "arcane" },
  psychic: { body: "#c94f9b", ink: "#ffffff", accent: "#ffb3e0", effect: "glow" },
};
const TYPED_CREATURE = {
  undead: TYPED_DAMAGE.necrotic,
  fiend: TYPED_DAMAGE.fire,
  celestial: TYPED_DAMAGE.radiant,
  aberration: TYPED_DAMAGE.psychic,
  fey: { body: "#3f9a5a", ink: "#f0ffe8", accent: "#b8ffcf", effect: "sparkles" },
  elemental: TYPED_DAMAGE.lightning,
  construct: { body: "#8a8f99", ink: "#1d2026", accent: "#d0d4da", effect: "none" },
  dragon: { body: "#7a1414", ink: "#ffd27a", accent: "#e0a030", effect: "embers" },
  ooze: TYPED_DAMAGE.acid,
  plant: { body: "#4f6b2a", ink: "#e8f5c8", accent: "#a6c46a", effect: "none" },
};
const typedLook = (base, tint) => (base && tint ? diceLook({ ...base, ...tint }) ?? base : base);

// A seat by who sits in it, not by its connection (new on every reload): the GM, or a player's name.
const seatKey = (client) => (client.role === "dm" ? "@gm" : String(client.name ?? "").toLowerCase());

function createTableChat(ctx) {
  const {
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
    getRecords,
    getDice,
    getModifiers,
    actRoll,
    getMap,
    getCombat,
    getOptions,
    getAsking,
    getAgentHandle,
    triggersNow,
    artForCharacter,
    hiddenFor,
    seatOf,
    send,
    broadcast,
    onChange,
  } = ctx;

  // When each folder last played (the same sound again only after a pause).
  const lastSound = new Map();

  function emitCombatVfx(vfx) {
    if (!vfx) return;
    for (const [ws, client] of clients) {
      if (!client.joined) continue;
      const view = vfxForSeat(vfx, seatOf(client));
      if (view) send(ws, { type: "combat-vfx", vfx: view });
    }
  }

  // Chat languages: the characters who understand a line spoken in one, and what each seat reads of it
  // (its words if one of their characters knows the language or they said it, its sounds if not).
  function understoodBy(lang) {
    return getRecords()
      .list({ type: "character" })
      .filter((record) => languages.knows(record.data, lang))
      .map((record) => record.name)
      .slice(0, 24);
  }

  function heard(client, line) {
    if (!line.lang || client.role === "dm") return line;
    const { understood, ...rest } = line;
    if (line.id === client.id || (typeof line.sentBy === "string" && line.sentBy === seatKey(client))) return rest;
    // Understood by one of this reader's characters (the GM's list, or worked out now: no cap on how many know it).
    const theirs = getRecords().list({ type: "character", owner: client.name });
    if (theirs.some((record) => (understood ?? []).includes(record.name) || languages.knows(record.data, line.lang))) return rest;
    return { ...rest, text: languages.garble(line.text, line.lang), garbled: true };
  }

  // What a player is sent with every unidentified item called by its unidentified name (a weapon's
  // attack on the tracker, a line in chat): the GM's seat gets it as it is (records.cjs hideNames).
  // A creature whose token has a "players call it" name (FG's unidentified name) is called that too, in
  // the tracker and chat, unless another token of the same name is known by it.
  let cachedPlayerNamesBase = null;
  let cachedPlayerNamesKey = "";
  let cachedPlayerNamesMap = null;
  function forPlayer(client, value) {
    if (client.role === "dm") return value;
    const base = getRecords().hiddenNames();
    const tokens = getMap().tokens();
    let creatures = null;
    for (const token of tokens) {
      if (token.unidentified && token.name && token.name.trim().length >= 3 && token.unidentified !== token.name) {
        (creatures ??= []).push(token);
      }
    }
    if (!creatures) return hideNames(value, base);
    const known = new Set();
    for (const token of tokens) if (!token.unidentified) known.add(token.name);
    let key = "";
    for (const token of creatures) if (!known.has(token.name)) key += `${token.name.trim()}=${token.unidentified}\0`;
    if (!key) return hideNames(value, base);
    // Keep one Map instance while inputs are unchanged so records.cjs's WeakMap regex cache hits across all clients.
    if (base !== cachedPlayerNamesBase || key !== cachedPlayerNamesKey) {
      const names = new Map(base);
      for (const token of creatures) if (!known.has(token.name)) names.set(token.name.trim(), token.unidentified);
      cachedPlayerNamesBase = base;
      cachedPlayerNamesKey = key;
      cachedPlayerNamesMap = names;
    }
    return hideNames(value, cachedPlayerNamesMap);
  }

  // A secret line (FG's GM-only message: a hidden creature's turn) reaches the
  // GM, and the one seat it is shown to (shownTo).
  const seesLine = (client, line) => {
    // A self roll (Foundry's /selfroll) is the roller's alone.
    const sentIt = client.id === line.id || (typeof line.sentBy === "string" && line.sentBy === seatKey(client));
    if (line.self) return sentIt;
    // A line for the players a map is shared with (its doors): theirs and the GM's alone.
    if (Array.isArray(line.audience) && client.role !== "dm" && !line.audience.some((name) => sameName(name, client.name))) return false;
    // A whisper: who sent it, who it is to, and always the GM (mandatory).
    // Other players never see whispers they are neither sender nor recipient of.
    if (line.to)
      return (
        client.role === "dm" ||
        sentIt ||
        // To a seat by its name (a player, the GM's "GM"): that seat; otherwise to whoever holds the character of that name
        // (never falling back to a character when the target matches an account, lingering seat, or seated person).
        line.to.some((name) => sameName(name, client.name) || (!RESERVED_NAMES.has(String(name).toLowerCase()) && !isSeatOrAccountName(name) && getRecords().list({ type: "character", owner: client.name }).some((record) => sameName(name, record.name))))
      );
    if (line.playersOnly) return client.role !== "dm";
    return !line.secret || client.role === "dm" || (line.shownTo && line.shownTo === client.name);
  };

  // Which of the roller's dice sets a roll is thrown with: damage dice for a
  // damage roll; the GM's NPC dice for a roll as a creature (not the GM, not a
  // character); else their own.
  function lookForOwn(entry, roller, hand) {
    const records = getRecords();
    const label = String(entry.roll?.label ?? "");
    // Who the roll is for: a tracker roll names its actor (by); else who it is from. The tracker's own voice decides nothing.
    const from = String(entry.roll?.by || entry.from || "");
    // A character's own dice (the character tier, kept on its record) for a roll as that character.
    const character = from ? records.list({ type: "character" }).find((record) => sameName(record.name, from) && (roller.role === "dm" || sameName(record.owner, roller.name))) : null;
    const own = character?.data?.dice;
    const damage = /^\[DAMAGE\]/.test(label);
    if (own && damage && diceLook(own.damage)) return diceLook(own.damage);
    if (hand.looks?.damage && damage) return hand.looks.damage;
    if (own && diceLook(own.look)) return diceLook(own.look);
    const asCreature =
      roller.role === "dm" && from && !sameName(from, roller.name) && !/^(gm|dm|agent|combat)$/i.test(from) && !records.list({ type: "character" }).some((record) => sameName(record.name, from));
    if (hand.looks?.npc && asCreature) return hand.looks.npc;
    return hand.look ?? null;
  }

  function lookFor(entry, roller, hand) {
    const chosen = lookForOwn(entry, roller, hand);
    if (getOptions().typedDice === false) return chosen;
    const label = String(entry.roll?.label ?? "");
    const kind = /\[TYPE:\s*([a-z]+)/i.exec(label)?.[1]?.toLowerCase();
    if (/^\[DAMAGE\]/.test(label) && kind && TYPED_DAMAGE[kind]) return typedLook(chosen ?? hand.look, TYPED_DAMAGE[kind]);
    // A creature's roll (the GM's, as a creature of the tracker or an NPC): its type's colours.
    const from = String(entry.roll?.by || entry.from || "");
    if (roller.role === "dm" && from && !/^\[DAMAGE\]/.test(label)) {
      const creature = getRecords().list({ type: "npc" }).find((record) => sameName(record.name, from.replace(/\s+\d+$/, "")));
      const type = String(creature?.data?.type ?? "").toLowerCase().split(/[\s(]/)[0];
      if (TYPED_CREATURE[type]) return typedLook(chosen ?? hand.look, TYPED_CREATURE[type]);
    }
    return chosen;
  }

  // The record a chat line speaks for: its roll's actor or who it is from; a
  // character by name, or (from the GM's side) a creature in the fight or an NPC.
  const spokenArt = new Set();
  // A seat may have a record's pictures when it can see the record, a visible token of it is on the map, or it
  // speaks in chat (its card aside).
  const seesRecordArt = (client, record, card = false) =>
    Boolean(record) && (client.role === "dm" || canSee(record, seatOf(client)) || (!hiddenFor(client) && getMap().tokens().some((item) => item.recordId === record.id && !item.hidden)) || (!card && spokenArt.has(record.id)));
  // One of the campaign's own tokens or portraits (@campaign/) is a player's once the table uses it where they see
  // it: a record's token or portrait (its own, its race and class's, or its kind's), as the map and sheets show it.
  // A character's or the party's pictures show to the whole table (the party sheet, the character list). A WebM's
  // still (its .png beside it) goes with it.
  // A token's own picture (one picked at random from its record's folder) shows to everyone who sees the token.
  const campaignArtUsed = (client, wanted) =>
    (!hiddenFor(client) && getMap().tokens().some((token) => token.artId === wanted && !token.hidden)) ||
    getRecords().list().some((record) => {
      // Player notes can never expose GM campaign-folder art.
      if (record.type === "note") return false;
      const data = record.data ?? {};
      const pictures = [data.token, data.portrait, data.picture];
      const id = /\.png$/i.test(wanted) && pictures.includes(wanted.replace(/\.png$/i, ".webm")) ? wanted.replace(/\.png$/i, ".webm") : wanted;
      const named = pictures.includes(id);
      if (named && (record.type === "character" || record.type === "party")) return true;
      if (!named && record.type === "character" && artForCharacter(data) !== id) return false;
      // A creature's kind's picture shows on its tokens: only one with a token on the map is asked.
      if (!named && record.type !== "character" && !(!hiddenFor(client) && getMap().tokens().some((item) => item.recordId === record.id && !item.hidden) && ["token", "portrait"].some((kind) => art?.creature?.(record, record.id, kind) === id))) return false;
      return seesRecordArt(client, record);
    });

  function speakerRecord(entry, gmSide) {
    const records = getRecords();
    const name = String(entry.roll?.by || entry.from || "").trim();
    if (!name || /^(gm|dm|agent|combat|table|map|calendar|clocks)$/i.test(name)) return null;
    const character = records.list({ type: "character" }).find((record) => sameName(record.name, name));
    if (character) return character;
    if (!gmSide) return null;
    let fighting = null;
    try {
      fighting = getCombat().entries().find((item) => sameName(item.name, name) && item.recordId);
    } catch {
      /* the tracker is not made yet (a line while the table opens) */
    }
    const linked = fighting ? records.get(fighting.recordId) : null;
    if (linked) return linked;
    return records.list({ type: "npc" }).find((record) => sameName(record.name, name)) ?? null;
  }

  // Manual dice for a sheet's or the tracker's roll: the faces the roller typed in go first (dice.force), any not used
  // are dropped after it; the rolls it made are marked [MANUAL].
  let manualNow = 0;
  // The host's draws when the typed faces went in (or at the last line marked): a line whose dice were not all typed
  // in says so.
  let manualDraws = 0;
  const manualOf = (msg, client) => {
    if (client && client.role !== "dm" && !getOptions().allowPlayerManualDice) return [];
    return Array.isArray(msg.manual) ? msg.manual.slice(0, 40).map((value) => Math.round(Number(value))).filter((value) => Number.isFinite(value) && value >= 1 && value <= 100) : [];
  };
  async function withManual(msg, go, client = null) {
    const faces = manualOf(msg, client);
    if (!faces.length) return go();
    const dice = getDice();
    dice.clearForced?.();
    dice.force(faces);
    if (!manualNow) manualDraws = dice.hostDraws?.() ?? 0;
    manualNow++;
    try {
      return await go();
    } finally {
      manualNow--;
      dice.clearForced?.();
    }
  }

  let msgSeq = 0;
  for (const existing of chat) {
    if (!existing.msgId) existing.msgId = `m-${++msgSeq}-${Number(existing.at || Date.now()).toString(36)}`;
  }

  function addChat(entry) {
    if (!entry.msgId) entry.msgId = `m-${++msgSeq}-${Date.now().toString(36)}`;
    const dice = getDice();
    const modifiers = getModifiers();
    const records = getRecords();
    const map = getMap();
    const combat = getCombat();
    const options = getOptions();
    const asking = getAsking();
    if (manualNow && entry.roll && !/\[MANUAL/.test(String(entry.roll.label ?? ""))) {
      const draws = dice.hostDraws?.() ?? 0;
      const mixed = draws > manualDraws;
      manualDraws = draws;
      entry.roll = { ...entry.roll, label: `${String(entry.roll.label ?? "")} ${mixed ? "[MANUAL, some dice the host's]" : "[MANUAL]"}`.trim() };
    }
    // The roller's roll mode (the chat bar's): the GM and them, the GM alone, or them alone.
    const asked = entry.roll && !entry.secret && !entry.self && !entry.to && !entry.tower ? modifiers.modeNow() : null;
    if (asked) {
      const { mode, seat } = asked;
      if (mode === "self") Object.assign(entry, { self: true, id: seat.id });
      else if (mode === "gm") Object.assign(entry, { secret: true, ...(seat.gm ? {} : { shownTo: seat.name }) });
      else if (mode === "blind") {
        entry.secret = true;
        // The roller sees only that it was rolled (Foundry's blind roll).
        if (!seat.gm) {
          const ws = [...clients.entries()].find(([, client]) => client.id === seat.id)?.[0];
          if (ws) send(ws, { type: "chat", id: seat.id, from: entry.from, text: `[BLIND] ${String(entry.roll.label ?? "").slice(0, 120)} [${entry.roll.formula}]`.replace(/\s+/g, " "), at: Date.now(), tower: true });
        }
      }
    }
    if (!entry.sentBy) {
      const sender = [...clients.values()].find((client) => client.id === entry.id);
      if (sender) entry.sentBy = seatKey(sender);
    }
    // A roll goes out with the throw its roller just made, for the 3D dice.
    // (A tracker's roll is the agent's: it is thrown by the seat that just asked for it.)
    let roller = null;
    if (entry.roll) {
      // An agent's roll (it acts as the GM) is thrown with the GM's dice: the characters' own, the creatures', the damage set.
      const agentRoll = entry.id === "agent" || /^(agent|combat)$/i.test(String(entry.from ?? ""));
      roller =
        [...clients.values()].find((client) => client.id === entry.id) ??
        (asking && Date.now() - asking.at < 1500 ? asking.client : null) ??
        (agentRoll ? [...clients.values()].find((client) => client.role === "dm") ?? null : null);
      // The GM's sets from their saved settings when their screen has not rolled yet (no hand to remember).
      const savedPref = !roller?.hand && agentRoll && roller ? prefs.get(prefsKey(roller)) : null;
      const hand = roller?.hand ?? (savedPref ? { look: diceLook(savedPref.look), looks: { npc: diceLook(savedPref.npc), damage: diceLook(savedPref.damage) }, at: 0 } : null);
      if (hand && Date.now() - hand.at < 4000 && hand.throw) entry.roll.throw = hand.throw;
      const look = hand ? lookFor(entry, roller, hand) : null;
      if (look) entry.roll.look = look;
    }
    // A trigger's sound goes with the line: every seat that sees it hears it (as its result shows).
    if (sounds && !entry.sound) {
      const found = soundFor(entry, triggersNow(), sounds);
      const hidden = Boolean(entry.secret || entry.self || entry.tower || /^\[(TOWER|BLIND)\]/i.test(String(entry.roll?.label ?? "")));
      // Behind-the-screen / dice-tower rolls NEVER announce a Nat 20 crit or Nat 1 fumble cue.
      const isCritOrFumble = Boolean(found && /\/(Critical Hit|Fumble)\b|\/(Crit|Fumble)\//i.test(found.id));
      const combatLine = /^\[(ATTACK|DAMAGE|HEAL|INIT|SHIP ATTACK|SHIP DAMAGE)\]/.test(String(entry.roll?.label ?? ""));
      const allowed = !hidden || (!isCritOrFumble && (options.soundHidden === "all" || (options.soundHidden === "combat" && combatLine)));
      const folder = found ? found.id.split("/").slice(0, -1).join("/") : "";
      const again = found && Date.now() - (lastSound.get(folder) ?? 0) < options.soundRepeat * 1000;
      if (found && allowed && !again) {
        entry.sound = found.id;
        lastSound.set(folder, Date.now());
      }
      // A weapon's blow landing: the clang, jangle or thud of what the target wears, after the line's own sound.
      const impact = allowed ? impactFor(entry, sounds, (name) => {
        const fighting = combat.entries().find((item) => item.name === name);
        return records.get(fighting?.recordId ?? "") ?? map.tokens().map((token) => records.get(token.recordId ?? "")).find((record) => record?.name === name) ?? null;
      }) : null;
      if (impact) entry.impact = impact;
    }
    // What the GM's seat (or the GM's agent) says carries the GM's chat picture.
    const speaker = [...clients.values()].find((client) => client.id === entry.id);
    if (speaker?.role === "dm" || (entry.id === "agent" && ["Agent", "GM", "DM"].includes(entry.from))) entry.gm = true;
    // Who speaks (FG's chat portrait): a character, or a creature the GM speaks or rolls as (/id, the tracker).
    if (!entry.recordId && entry.kind !== "story") {
      const found = speakerRecord(entry, speaker?.role === "dm" || entry.id === "agent" || entry.id === "table");
      if (found) {
        entry.recordId = found.id;
        // Its art is the players' to fetch only when they see the line (not a secret roll as a hidden creature).
        if (!entry.self && (!entry.secret || entry.shownTo)) spokenArt.add(found.id);
        if (speaker && speaker.role !== "dm") speaker.lastSpokenAs = found.id;
      }
    }
    // A player speaking as themselves: their character's token beside the line (as the GM has the GM icon):
    // the one they last spoke as, else their first.
    if (!entry.recordId && speaker && speaker.role !== "dm" && entry.kind !== "story") {
      const theirs = records.list({ type: "character", owner: speaker.name });
      const icon = theirs.find((record) => record.id === speaker.lastSpokenAs) ?? theirs[0];
      if (icon) {
        entry.iconRecord = icon.id;
        spokenArt.add(icon.id);
      }
    }
    // Tag natural-20 cheer category: players get player cheer clips, monsters/foes get monster cheer clips,
    // and plain DM/Agent rolls stay silent on natural 20.
    if (entry.roll && !entry.naturalCheer) {
      const actorRec = entry.recordId ? records.get(entry.recordId) : null;
      const ctList = combat.entries?.() ?? [];
      const combatActor =
        (entry.recordId ? ctList.find((item) => item.recordId === entry.recordId) : null) ??
        ctList.find((item) => item.name === entry.from) ??
        null;
      const isEnemy = actorRec?.type === "npc" || combatActor?.faction === "foe";
      if (isEnemy) {
        entry.naturalCheer = "monster";
      } else if (roller?.role === "player" && !entry.gm) {
        entry.naturalCheer = "player";
      }
    }
    chat.push(entry);
    if (chat.length > MAX_CHAT) chat.shift();
    // Secret / behind-the-screen / Dice Tower rolls: players who cannot see the result still see
    // dark unmarked Shadow Dice tumble across the table (ZERO values, totals, or crit/fumble cues sent!).
    const shadowSides =
      entry.roll && entry.secret && !entry.self
        ? (Array.isArray(entry.roll.terms) ? entry.roll.terms : [])
            .filter((t) => t && t.kind === "dice")
            .flatMap((t) => {
              const count = Math.min(20, Math.max(0, Array.isArray(t.rolls) ? t.rolls.length : Number(t.count) || 0));
              const sides = t.fate ? -1 : Number(t.sides) || 0;
              return sides ? Array.from({ length: count }, () => sides) : [];
            })
            .slice(0, 20)
        : [];
    for (const [ws, client] of clients) {
      if (seesLine(client, entry)) {
        send(ws, forPlayer(client, heard(client, { type: "chat", ...entry })));
      } else if (shadowSides.length > 0 && client.joined) {
        send(ws, { type: "shadow-roll", sides: shadowSides, ...(entry.roll.throw ? { throw: entry.roll.throw } : {}) });
      }
    }
    if (options.combatVfx?.mode && options.combatVfx.mode !== "off") {
      const currentScene = map.scene?.();
      if (currentScene) {
        const vfx = vfxForChat(entry, {
          options,
          tokens: map.tokens(),
          combatEntries: combat.entries(),
          templates: map.templates?.() ?? [],
          sceneId: currentScene.id,
          gridSize: currentScene.grid?.size ?? 70,
        });
        if (vfx) emitCombatVfx(vfx);
      }
    }
    onChange("table");
    return entry;
  }

  // A record's words as the players know it (an unidentified item as they see it), for the GM's Share.
  function sharedText(link) {
    if (!["record", "sheet", "note"].includes(link.kind)) return null;
    const record = getRecords().get(link.record);
    if (!record) return null;
    const seen = viewFor(record, { role: "player", name: "" });
    const data = seen.data ?? {};
    const words = [data.description, data.text, data.notes, data.nonid_notes, data.summary].find((value) => typeof value === "string" && value.trim()) ?? "";
    const { sanitizeFormatted } = require("../../shared/text/formatted.mjs");
    return { name: String(seen.name ?? "").slice(0, 120), type: record.type, text: sanitizeFormatted(String(words), 6000) };
  }

  function chatFor(client) {
    const since = chatCleared.get(clearKey(client)) ?? 0;
    return chat
      .filter((line) => (line.at ?? 0) > since && seesLine(client, line))
      .slice(-JOIN_CHAT)
      .map((line) => heard(client, line));
  }

  // label: what the roll is for ("Strength check"). from: who rolled.
  // tag: the asker's own marker (a wizard waiting for its roll), echoed back.
  // extra: what an action adds to its roll card (an attack's HIT or MISS, its target).
  // secret: the GM's only, or shown to that one seat too (a name).
  function rollDice(formula, label, from, id, tag, secret = false, extra = null) {
    // The seat's modifier stack, by what the label says the roll is (none for hit points, ongoing damage...).
    // modKind: a plain roll (the tray, /roll) says so, whatever its label's words.
    const result = actRoll(formula, extra?.mods === false ? "none" : extra?.modKind ?? modifierKind(label), String(label ?? ""));
    if (extra && ("mods" in extra || "modKind" in extra)) {
      extra = { ...extra };
      delete extra.mods;
      delete extra.modKind;
    }
    label = edgeTagged(result, label);
    const roll = { ...result, label: text(label, "").slice(0, 160), ...(tag ? { tag: text(tag, "").slice(0, 80) } : {}), ...(extra ?? {}) };
    addChat({ id, from, text: "", roll, at: Date.now(), ...(secret ? { secret: true } : {}), ...(typeof secret === "string" ? { shownTo: secret } : {}) });
    return roll;
  }

  // Ask the players (the party sheet's group roll): a card in chat; each row rolled by its owner
  // (their own sheet roll and modifier box), or by the GM; the summary when all have rolled.
  function postPrompt(spec, from = "GM") {
    const id = crypto.randomBytes(6).toString("hex");
    const prompt = { id, kind: text(spec.kind, "check").slice(0, 12), attribute: text(spec.attribute, "").slice(0, 60), skill: text(spec.skill, "").slice(0, 60), dc: num(spec.dc, 0), label: text(spec.label, "Group roll").slice(0, 120), rows: (spec.rows ?? []).slice(0, 40).map((row) => ({ id: text(row.id, "").slice(0, 160), name: text(row.name, "").slice(0, 80), owner: text(row.owner, "").slice(0, 24) })) };
    addChat({ id: "table", from: text(from, "GM").slice(0, 24), text: prompt.label, at: Date.now(), prompt, gm: true });
    return prompt;
  }

  async function promptRoll(promptId, memberId, seat) {
    const line = chat.find((item) => item.prompt?.id === promptId);
    if (!line) throw new Error("That roll is no longer asked for.");
    const prompt = line.prompt;
    const row = prompt.rows.find((item) => item.id === memberId);
    if (!row) throw new Error("They are not asked for this roll.");
    if (row.total !== undefined) throw new Error(`${row.name} has rolled already.`);
    if (seat.role !== "dm" && !sameName(row.owner, seat.name)) throw new Error(`${row.name} is not yours to roll for.`);
    const record = getRecords().get(row.id);
    if (!record) throw new Error(`${row.name} is gone.`);
    row.total = null;
    try {
      // Rolled as the character (its portrait on the line), from whoever clicked.
      const result = await party.rollForMember(getAgentHandle(), record, prompt, record.name);
      row.total = result.total;
      row.success = result.success;
    } catch (error) {
      delete row.total;
      throw error;
    }
    if (prompt.rows.every((item) => item.total !== undefined && item.total !== null)) {
      prompt.done = true;
      const judged = prompt.rows.some((item) => typeof item.success === "boolean");
      const passed = prompt.rows.filter((item) => item.success).length;
      const failed = prompt.rows.filter((item) => item.success === false).map((item) => item.name);
      addChat({ id: "table", from: "GM", text: judged ? `${prompt.label}: ${passed} of ${prompt.rows.length} succeed.${failed.length ? ` Failed: ${failed.join(", ")}.` : ""}` : `${prompt.label}: ${prompt.rows.map((item) => `${item.name} ${item.total}`).join(", ")}.`, at: Date.now(), gm: true });
    }
    broadcast({ type: "prompt", prompt });
    onChange("table");
    return prompt;
  }

  function readAloud(words, title, by = { id: "agent", name: "GM" }) {
    const said = String(words).trim().slice(0, 6000);
    if (!said) throw new Error("Nothing to read.");
    addChat({ id: by.id, from: text(by.name, "GM").slice(0, 24), text: said, at: Date.now(), kind: "readaloud", ...(title ? { title: String(title).slice(0, 120) } : {}) });
    broadcast({ type: "read-aloud", text: said, title: String(title ?? "").slice(0, 120), at: Date.now() });
    return { read: said.length };
  }

  // Reveal a hidden GM roll or Dice Tower roll to the entire table (right-click -> Reveal to table).
  function revealChat(msgId, seat) {
    if (seat.role !== "dm") throw new Error("Only the GM can reveal hidden rolls.");
    const wanted = String(msgId ?? "").trim();
    if (!wanted) throw new Error("Which chat line should be revealed?");
    const entry = chat.find((item) => item.msgId === wanted);
    if (!entry) throw new Error("That chat line is no longer in history.");
    if (entry.self) throw new Error("Private self-rolls cannot be revealed.");
    if (!entry.secret && !entry.tower) return entry;
    delete entry.secret;
    delete entry.tower;
    delete entry.shownTo;
    entry.revealed = true;
    if (entry.recordId) spokenArt.add(entry.recordId);
    for (const [ws, client] of clients) {
      if (!client.joined) continue;
      send(ws, { type: "chat-reveal", msgId: entry.msgId, line: forPlayer(client, heard(client, entry)) });
    }
    onChange("table");
    return entry;
  }

  // Spend 5E Inspiration or optional DM Luck points on a previous d20 roll in chat.
  function rerollChat(msgId, resource, client) {
    const wanted = String(msgId ?? "").trim();
    const kind = String(resource ?? "").trim();
    if (!["inspiration", "luck-reroll", "luck-plus"].includes(kind)) throw new Error("Unknown reroll resource.");
    const entry = chat.find((item) => item.msgId === wanted);
    if (!entry || !entry.roll) throw new Error("That roll is no longer available.");
    const terms = Array.isArray(entry.roll.terms) ? entry.roll.terms : [];
    const hasD20 = terms.some((t) => t && t.kind === "dice" && Number(t.sides) === 20) || /\bd20\b/i.test(String(entry.roll.formula ?? ""));
    if (!hasD20) throw new Error("Inspiration and Luck only apply to d20 rolls.");
    const records = getRecords();
    const byName = String(entry.roll.by || entry.from || "").trim();
    const record =
      (entry.recordId && records.get(entry.recordId)?.type === "character" ? records.get(entry.recordId) : null) ??
      records.list({ type: "character" }).find((r) => sameName(r.name, byName)) ??
      (client.role !== "dm" ? records.list({ type: "character", owner: client.name })[0] ?? null : null);
    if (!record || record.type !== "character") throw new Error("No character sheet is linked to that roll.");
    if (client.role !== "dm" && !sameName(record.owner, client.name)) throw new Error(`You can only spend ${record.name}'s resources if you control them.`);
    const rules = getOptions().rules ?? {};
    const maxInsp = Number(rules.HRIS) || 1;
    const luckMode = String(rules.HRLUCK ?? "");
    const cleanLabel = String(entry.roll.label ?? "Roll")
      .replace(/^\[(INSPIRATION REROLL|LUCK REROLL|LUCKY|TOWER|BLIND)\]\s*/i, "")
      .replace(/\s*\(was\s+-?\d+[^)]*\)\s*$/i, "")
      .trim();
    const oldTotal = Number(entry.roll.total) || 0;
    const data = structuredClone(record.data ?? {});
    const gmSeat = { role: "dm", name: "GM" };

    if (kind === "inspiration") {
      const cur = Math.max(0, Math.round(Number(data.inspiration) || 0));
      if (cur < 1) throw new Error(`${record.name} has no Inspiration left.`);
      data.inspiration = cur - 1;
      records.update(record.id, { data }, gmSeat, { replace: true });
      const dice = getDice();
      const formula = String(entry.roll.formula || "1d20");
      const rolled = dice.roll(formula);
      const label = `[INSPIRATION REROLL] ${cleanLabel} (was ${oldTotal})`.slice(0, 160);
      return addChat({
        id: client.id,
        from: record.name,
        recordId: record.id,
        text: "",
        roll: { ...rolled, label, by: record.name },
        at: Date.now(),
        naturalCheer: "player",
        ...(entry.secret ? { secret: true, ...(entry.shownTo ? { shownTo: entry.shownTo } : {}) } : {}),
      });
    }

    if (!luckMode) throw new Error("Luck points are not enabled for this table.");
    const maxLuck = luckMode === "tov" ? 5 : 3;
    const curLuck = Math.max(0, Math.round(Number(data.luck) || 0));

    if (kind === "luck-plus") {
      if (luckMode !== "tov") throw new Error("+1 Luck bonus is only available in Tales of the Valiant Luck mode.");
      if (curLuck < 1) throw new Error(`${record.name} has no Luck points left.`);
      data.luck = curLuck - 1;
      records.update(record.id, { data }, gmSeat, { replace: true });
      const before = Number(entry.roll.total) || 0;
      entry.roll.luckBonus = (Number(entry.roll.luckBonus) || 0) + 1;
      entry.roll.total = before + 1;
      for (const [ws, peer] of clients) {
        if (peer.joined && seesLine(peer, entry)) {
          send(ws, { type: "chat-reveal", msgId: entry.msgId, line: forPlayer(peer, heard(peer, entry)) });
        }
      }
      onChange("table");
      return addChat({
        id: client.id,
        from: record.name,
        recordId: record.id,
        text: `[LUCK +1] ${record.name} spends 1 Luck on ${cleanLabel}: ${before} → ${entry.roll.total} (${data.luck} of ${maxLuck} Luck left).`,
        at: Date.now(),
        ...(entry.secret ? { secret: true, ...(entry.shownTo ? { shownTo: entry.shownTo } : {}) } : {}),
      });
    }

    // kind === "luck-reroll"
    const cost = luckMode === "tov" ? 3 : 1;
    if (curLuck < cost) throw new Error(`${record.name} needs ${cost} Luck point${cost === 1 ? "" : "s"} (has ${curLuck}).`);
    data.luck = curLuck - cost;
    records.update(record.id, { data }, gmSeat, { replace: true });
    const dice = getDice();
    let formula = String(entry.roll.formula || "1d20");
    if (luckMode === "lucky") {
      // Extra single d20 with the same modifier as the original roll
      const d20Term = terms.find((t) => t && t.kind === "dice" && Number(t.sides) === 20);
      const flatMod = d20Term ? oldTotal - (Number(d20Term.sum) || 0) : 0;
      formula = flatMod ? `1d20${flatMod > 0 ? "+" : ""}${flatMod}` : "1d20";
    }
    const rolled = dice.roll(formula);
    const best = luckMode === "lucky" ? Math.max(oldTotal, Number(rolled.total) || 0) : Number(rolled.total) || 0;
    const tag = luckMode === "lucky" ? "[LUCKY]" : "[LUCK REROLL]";
    const suffix = luckMode === "lucky" ? `(was ${oldTotal} · best ${best})` : `(was ${oldTotal})`;
    const label = `${tag} ${cleanLabel} ${suffix}`.slice(0, 160);
    return addChat({
      id: client.id,
      from: record.name,
      recordId: record.id,
      text: "",
      roll: { ...rolled, label, by: record.name },
      at: Date.now(),
      naturalCheer: "player",
      ...(entry.secret ? { secret: true, ...(entry.shownTo ? { shownTo: entry.shownTo } : {}) } : {}),
    });
  }

  return {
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
  };
}

module.exports = { createTableChat };
