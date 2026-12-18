// WebSocket session management, authentication/join handshake, lingering reconnects, bans, accounts, roster, presence, and heartbeat.
const crypto = require("crypto");
const { RESERVED_NAMES } = require("../records.cjs");
const { run: modifierScope } = require("../modifiers.cjs");
const { createMapStream } = require("../mapStream.cjs");
const party = require("../party.cjs");
const { isLoopback, decideRole, sameSecret } = require("./addresses.cjs");
const { text } = require("./values.cjs");
const { diceThrow, diceLook } = require("./dice.cjs");
const { PAUSE_HOLDS } = require("./permissions.cjs");

const MAX_CLIENTS = 16;

function createTableSessions(ctx) {
  const {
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
    getBookSounds,
    getBookFixFlags,
    sameName,
    getPassword,
    getHostToken,
    getRelaySecret,
    getScene,
    getImage,
    getPreloaded,
    getImageVersion,
    getRecords,
    getMap,
    getCalendar,
    getClocks,
    getTheater,
    getAudio,
    getModifiers,
    getOptions,
    getAgentHandle,
    setAsking,
    packGamesNow,
    hiddenFor,
    emptyView,
    seatOf,
    combatFor,
    chatFor,
    forPlayer,
    optionsOut,
    torchListFor,
    syncTorches,
    shelfView,
    slotsFor,
    recordFor,
    addChat,
    sendMaps,
    syncSeatExplored,
    onChange,
  } = ctx;

  // Partition large visible record lists into bounded <= 1 MiB pages so welcome frames
  // never exceed Cloudflare Relay's 16 MiB reconstructed WebSocket message cap.
  // Prioritize campaign characters & campaign records on page 0 so players always receive
  // their own characters immediately in the welcome frame before read-only book compendiums stream.
  const WELCOME_RECORD_PAGE_BYTES = 1024 * 1024;
  function paginateRecords(list) {
    if (!Array.isArray(list) || list.length === 0) return [[]];
    const priority = (rec) => (!rec?.source ? (rec?.type === "character" ? 0 : 1) : 2);
    const ordered = [...list].sort((a, b) => priority(a) - priority(b));
    const pages = [];
    let current = [];
    let currentBytes = 2;
    for (const rec of ordered) {
      const len = Buffer.byteLength(JSON.stringify(rec)) + 1;
      if (current.length > 0 && currentBytes + len > WELCOME_RECORD_PAGE_BYTES) {
        pages.push(current);
        current = [];
        currentBytes = 2;
      }
      current.push(rec);
      currentBytes += len;
    }
    if (current.length > 0) pages.push(current);
    return pages;
  }

  const EPHEMERAL_BACKPRESSURE_BYTES = 256 * 1024;
  function send(ws, message) {
    if (ws.readyState !== ws.OPEN) return;
    if (message?.type === "ruler" && ws.bufferedAmount > EPHEMERAL_BACKPRESSURE_BYTES) return;
    ws.send(JSON.stringify(message));
  }

  function broadcast(message, except) {
    const data = JSON.stringify(message);
    const ephemeral = message?.type === "ruler";
    for (const ws of clients.keys()) {
      if (ws === except || ws.readyState !== ws.OPEN) continue;
      if (ephemeral && ws.bufferedAmount > EPHEMERAL_BACKPRESSURE_BYTES) continue;
      ws.send(data);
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
    return getRecords()
      .list({ type: "character" })
      .filter((record) => !player || record.visibility !== "gm")
      .map((record) => {
        const data = record.data ?? {};
        // Its classes where its game's manifest says it keeps them (no game known here).
        const { rulesetOfRecord } = require("../../shared/rulesets/registry.mjs");
        const classes = require("../../shared/rulesets/summary.mjs").classLine(rulesetOfRecord(data.ruleset), data);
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
    return getRecords().list({ type: "character", owner: client.name }).some((record) => record.name === wanted) ? wanted : "";
  }

  // A player takes a character no one holds (FG's Character Selection): it
  // becomes theirs, seen by them and the GM.
  function takeCharacter(client, id) {
    if (client.role === "dm") throw new Error("The GM gives a character to a player by setting its owner.");
    const records = getRecords();
    const record = records.get(text(id, ""));
    if (!record || record.type !== "character") throw new Error("There is no such character.");
    if (record.owner && record.owner !== client.name) throw new Error(`${record.name} is ${record.owner}'s.`);
    // A character no one holds may be taken once the GM has released it (the GM's own stay the GM's).
    if (!record.owner && record.visibility === "gm") throw new Error(`${record.name} is the GM's: ask the GM to release it.`);
    const taken = records.update(record.id, { owner: client.name, visibility: "owner" }, { role: "dm", name: "GM" });
    getMap().reown(record.id, client.name);
    sendRoster();
    return taken;
  }

  // The GM's say over a character: give (assign) it to a player (they hold it: Brenda plays Steve's tonight),
  // release it (no one holds it; players may look it over and take it: the pregens for a player whose
  // character died), or keep it (the GM's own, hidden from players). Its tokens on every map follow.
  function characterOwner(id, action, player = "") {
    const records = getRecords();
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
    getMap().reown(record.id, patch.owner);
    sendRoster();
    return changedRecord;
  }

  // The scene a player is sent: the map and lights. Walls stay on the host
  // and tokens come with the player's map view.
  function sceneFor(client) {
    const scene = getScene();
    if (!scene) return null;
    // Not shared: a player is sent no map.
    if (hiddenFor(client)) return null;
    const image = getImage();
    const { walls, tokens, lights, regions: _regions, ...shown } = scene;
    return {
      ...shown,
      image: image ? `/table/image?token=${client.assetToken}&v=${image.hash ?? getImageVersion()}` : null,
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

  // A dead connection (a laptop asleep, a network gone) is found by its missing pongs and closed.
  // For relayed clients, ws.ping() only reaches the local relay proxy on 127.0.0.1, so we also
  // send end-to-end app heartbeats ({ type: "hb" }) and reap silent relayed seats after 3 intervals.
  const HEARTBEAT_MS = Math.max(200, Number(process.env.KRAKEN_HEARTBEAT_MS) || 15000);
  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const [ws, client] of clients) {
      if (client.relayed) {
        if (now - (ws.krakenLastMsg || 0) > HEARTBEAT_MS * 3) {
          ws.terminate();
          continue;
        }
        send(ws, { type: "hb", t: now });
        continue;
      }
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

  // Wrong passwords (the table's or an account's), by normalized address: after five
  // in a row, that address waits before it may try again, longer each time, decaying after 15 minutes.
  const MISS_DECAY_MS = 15 * 60_000;
  const misses = new Map();
  const waitFor = (address) => {
    const key = plainAddress(address);
    const miss = misses.get(key);
    if (!miss) return 0;
    if (Date.now() - miss.lastAt > MISS_DECAY_MS) {
      misses.delete(key);
      return 0;
    }
    return Math.max(0, (miss.until ?? 0) - Date.now());
  };
  const missed = (address) => {
    const key = plainAddress(address);
    const now = Date.now();
    const prev = misses.get(key);
    const miss = prev && now - prev.lastAt <= MISS_DECAY_MS ? prev : { count: 0, until: 0, lastAt: now };
    miss.count += 1;
    miss.lastAt = now;
    if (miss.count >= 5) miss.until = now + Math.min(5 * 60_000, 15_000 * 2 ** (miss.count - 5));
    misses.set(key, miss);
    if (misses.size > 2000) misses.delete(misses.keys().next().value);
  };

  function attachWebSocket(wss, onJoinedMessage) {
    wss.on("connection", (ws, request) => {
      const relaySecret = getRelaySecret();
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
        relayed,
        address: plainAddress(remote),
      };
      ws.krakenAlive = true;
      ws.krakenLastMsg = Date.now();
      ws.on("pong", () => {
        ws.krakenAlive = true;
        ws.krakenLastMsg = Date.now();
      });
      const joinTimer = setTimeout(() => {
        if (!client.joined) ws.close();
      }, 10000);

      // Each request runs as its seat's (the modifier stack it reads, electron/modifiers.cjs).
      const onMessage = async (raw) => {
        let msg;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          if (!client.joined) ws.close();
          return;
        }
        if (!msg || typeof msg !== "object") return;
        ws.krakenAlive = true;
        ws.krakenLastMsg = Date.now();
        // End-to-end application heartbeat: works identically over direct LAN and Cloud Relay.
        if (msg.type === "hb") {
          send(ws, { type: "hb-ack", t: msg.t ?? Date.now() });
          return;
        }
        if (msg.type === "hb-ack") return;
        if (client.joined) setAsking({ client, at: Date.now() });
        // Any request may say how its dice are thrown; the roll it makes carries that.
        if (client.joined && (msg.throw || msg.look)) {
          const look = diceLook(msg.look) ?? client.hand?.look ?? null;
          // FG's other dice sets: the GM's NPC dice, and damage dice.
          const npc = diceLook(msg.looks?.npc);
          const damage = diceLook(msg.looks?.damage);
          client.hand = { throw: diceThrow(msg.throw), look, looks: msg.looks !== undefined ? (npc || damage ? { npc, damage } : null) : client.hand?.looks ?? null, at: Date.now() };
        }

        if (!client.joined) {
          if (client.joining) return;
          if (msg.type !== "join") {
            ws.close();
            return;
          }
          client.joining = true;
          const hostToken = getHostToken();
          const password = getPassword();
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
          // A full table: the GM's own window still sits, and so does a name already seated or lingering (a reconnect, which takes the
          // old seat's place or is refused below as a name already at the table).
          const asked = text(msg.name, "Player").slice(0, 24);
          const reseat =
            [...clients.values()].some((seat) => seat.role === "player" && sameName(seat.name, asked)) ||
            [...lingering.values()].some((held) => held.client.role === "player" && sameName(held.client.name, asked));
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
          let reusedAssetToken = "";
          let reusedReconnectToken = "";
          const givenReconnectToken = typeof msg.reconnectToken === "string" ? msg.reconnectToken.slice(0, 100) : "";
          if (client.role === "player") {
            const refuse = (reason, extra = {}) => {
              send(ws, { type: "no", reason, ...extra });
              ws.close();
            };
            // A non-account seat already at the table: only the SAME client (proving possession of the
            // per-seat reconnectToken issued in `ok`) may seamlessly take over its stale live socket
            // on F5 refresh, sleep/wake, or half-open TCP drop. Never allow IP/idle-time guessing to hijack a live seat.
            if (!accounts?.has(client.name)) {
              const existing = [...clients.entries()].find(([, seat]) => seat.role === "player" && sameName(seat.name, client.name));
              if (existing) {
                const [other, seat] = existing;
                const validToken = Boolean(givenReconnectToken && seat.reconnectToken && sameSecret(givenReconnectToken, seat.reconnectToken));
                if (msg.rejoin === true && validToken) {
                  replaced = true;
                  reusedAssetToken = seat.assetToken || "";
                  reusedReconnectToken = seat.reconnectToken || "";
                  seat.leaving = true;
                  clients.delete(other);
                  try { other.terminate(); } catch { /* ignore */ }
                } else {
                  return refuse(`Someone named ${client.name} is already at the table.`, { retry: true });
                }
              }
            }
            // A damaged accounts file: any name might be one with a password, so no player sits until the GM fixes it.
            if (accounts?.damaged?.()) return refuse("The table cannot check players' accounts right now. Ask the GM to look at the Players window.");
            const account = msg.account && typeof msg.account === "object" ? msg.account : {};
            const accountPassword = typeof account.password === "string" ? account.password : "";
            const accountToken = typeof account.token === "string" ? account.token.slice(0, 100) : "";
            if (accounts?.has(client.name)) {
              let signed = null;
              try {
                signed = accounts.signInAsync
                  ? await accounts.signInAsync(client.name, { password: accountPassword, token: accountToken })
                  : accounts.signIn(client.name, { password: accountPassword, token: accountToken });
              } catch (error) {
                return refuse(error instanceof Error ? error.message : "Signing in failed.", { retry: true });
              }
              if (ws.readyState !== 1) return;
              if (!signed && accountPassword) missed(remote);
              if (signed) misses.delete(plainAddress(remote));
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
                reusedAssetToken = reusedAssetToken || seat.assetToken || "";
                reusedReconnectToken = reusedReconnectToken || seat.reconnectToken || "";
                seat.leaving = true;
                send(other, { type: "kicked", reason: `${client.name} signed in somewhere else.` });
                other.close();
                removeClient(other);
              }
            } else if (accounts && accountPassword && !replaced) {
              try {
                const made = accounts.createAsync
                  ? await accounts.createAsync(client.name, accountPassword)
                  : accounts.create(client.name, accountPassword);
                if (ws.readyState !== 1) return;
                client.name = made.name;
                client.accountToken = made.token;
              } catch (error) {
                return refuse(error.message, { account: "new" });
              }
            }
          }
          // Any successful join clears prior wrong-password penalties for this address.
          misses.delete(plainAddress(remote));
          // A seat kept for this player after their connection dropped: theirs again (as /afk, raised hand, and assetToken were).
          const kept = client.role === "player" ? unlinger(client.name) : null;
          if (kept) {
            client.afk = kept.afk;
            client.handUp = kept.handUp;
          }
          const keptTokenMatches = Boolean(kept && (accounts?.has(client.name) || (givenReconnectToken && kept.reconnectToken && sameSecret(givenReconnectToken, kept.reconnectToken))));
          // Preserve assetToken & reconnectToken across verified reconnects so browser HTTP caches stay warm.
          client.assetToken = (keptTokenMatches ? kept.assetToken : "") || reusedAssetToken || crypto.randomBytes(18).toString("hex");
          client.reconnectToken = (keptTokenMatches ? kept.reconnectToken : "") || reusedReconnectToken || crypto.randomBytes(18).toString("hex");
          client.joined = true;
          clearTimeout(joinTimer);
          // Announce a newly connected player in chat (skip silent reconnects within grace or same-account seat takeovers).
          if (client.role === "player" && !kept && !replaced) {
            addChat({ id: "table", from: "Table", text: `${client.name} has connected.`, at: Date.now(), kind: "story" });
          }
          if (msg.mapProtocol === 1) client.mapStream = createMapStream();
          clients.set(ws, client);
          syncTorches?.(false);
          const records = getRecords();
          const map = getMap();
          const calendar = getCalendar();
          const clocks = getClocks();
          const theater = getTheater();
          const audio = getAudio();
          const modifiers = getModifiers();
          const preloaded = getPreloaded?.() ?? null;
          const welcomeMapRaw = client.mapStream ? null : (hiddenFor(client) ? emptyView() : map.viewFor(seatOf(client), client.assetToken));
          const visibleRecords = records.list({ seat: seatOf(client) }).map((record) => recordFor(record, seatOf(client)));
          const recordPages = paginateRecords(visibleRecords);
          const chunked = recordPages.length > 1;
          send(ws, {
            type: "ok",
            ruleset,
            ...(Array.isArray(msg.checkUses) ? { confirmedUses: itemReceipts.confirmed(client, msg.checkUses) } : {}),
            // The games the GM's packs define (shared/packgame): a seat makes their manifests from these.
            games: packGamesNow(),
            you: { id: client.id, name: client.name, role: client.role, assetToken: client.assetToken, reconnectToken: client.reconnectToken, ...(client.accountToken ? { accountToken: client.accountToken } : {}), account: Boolean(accounts?.has(client.name)) },
            players: playerList(),
            map: welcomeMapRaw,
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
            ...(client.role === "dm" ? { bookSounds: Object.fromEntries(getBookSounds()), bookFixFlags: getBookFixFlags?.() ?? {}, sceneSound: audio.sceneSoundView() } : {}),
            records: recordPages[0],
            ...(chunked ? { recordsTotal: visibleRecords.length, recordsChunked: true } : {}),
            scene: client.role === "player" ? sceneFor(client) : null,
            ...(client.role === "player" && preloaded?.hash ? { preloaded: `/table/image?token=${client.assetToken}&v=${preloaded.hash}` } : {}),
            roster: rosterView(client.role !== "dm"),
            ...(client.role === "dm" ? { bans } : {}),
          });
          // Stream remaining bounded record pages right after the authenticated welcome.
          for (let pageIdx = 1; pageIdx < recordPages.length; pageIdx++) {
            send(ws, { type: "records-page", records: recordPages[pageIdx], page: pageIdx, pages: recordPages.length, total: visibleRecords.length });
          }
          // Deliver the map baseline once via the map stream (never duplicated inside `ok` for mapProtocol=1 clients).
          if (client.mapStream || client.role === "dm") sendMaps(ws);
          else syncSeatExplored?.(ws, client, welcomeMapRaw);
          broadcast({ type: "players", players: playerList() }, ws);
          if (client.role === "player") sendRoster(ws);
          party
            .partyView(getAgentHandle(), client.role === "dm" ? null : PLAYER_VIEW)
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

        return onJoinedMessage(ws, client, msg);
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
        try { ws.terminate(); } catch { /* ignore */ }
      });
    });
  }

  function stopSessions() {
    clearInterval(heartbeat);
    for (const held of lingering.values()) clearTimeout(held.timer);
    lingering.clear();
    // 4003: the table closed (the GM left): players go back to the join screen, not into a reconnect.
    for (const ws of clients.keys()) ws.close(4003, "closed");
    clients.clear();
  }

  return {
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
  };
}

module.exports = { createTableSessions };
