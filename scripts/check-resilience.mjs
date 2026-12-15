// Priority 6 Browser & Multiplayer Resilience Protocol / Host / Relay Gate:
// 1. End-to-end app heartbeat (hb / hb-ack) + relayed zombie client reaping.
// 2. assetToken preservation across disconnect/reconnect + lingering HTTP authorization.
// 3. 12-player simultaneous disconnect & reconnect storm (6 accounts + 6 guests, zero lockouts / EPERM / duplicate chat).
// 4. Intentional Leave (code 4000) vs rapid guest rejoin:true takeover (without breaking duplicate-name refusal).
// 5. Late-arriving player catch-up: Party Vision explored fog union, ok.preloaded URL, live Theater Stage backdrop auth
//    (200 while live, 403 when stopped), Range/206 on /wallpaper/file, ETag/304 on /dice/file, and paused turn timer freeze.
// 6. relayClient.cjs live mock relay test: ws-close 4000 forwarding, multi-chunk HTTP streaming, and zombie ping/pong reconnect.
import "./loopback.mjs";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { WebSocket, WebSocketServer } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { createAccountStore } = require("../electron/accounts.cjs");

process.env.KRAKEN_RELAY_PING_MS = "250";
const { startRelay } = require("../electron/relayClient.cjs");

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function httpGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
  });
}

function connectSeat(port, join, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: extraHeaders });
    const msgs = [];
    const timer = setTimeout(() => {
      try { ws.terminate(); } catch { /* ignore */ }
      reject(new Error(`join timed out for ${join.name}`));
    }, 6000);
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      msgs.push(msg);
      if (msg.type === "ok" || msg.type === "no") {
        clearTimeout(timer);
        resolve({ ws, msg, msgs });
      }
    });
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
  });
}

function waitForMsg(ws, pred, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off("message", onMsg);
      reject(new Error("timed out waiting for ws message"));
    }, timeoutMs);
    const onMsg = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (!pred(msg)) return;
      clearTimeout(timer);
      ws.off("message", onMsg);
      resolve(msg);
    };
    ws.on("message", onMsg);
  });
}

function waitForClose(ws, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    if (ws.readyState === WebSocket.CLOSED) return resolve(true);
    const timer = setTimeout(() => reject(new Error("timed out waiting for ws close")), timeoutMs);
    ws.once("close", () => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const work = mkdtempSync(path.join(tmpdir(), "kraken-resilience-"));
const ownMapsDir = path.join(work, "maps");
mkdirSync(ownMapsDir, { recursive: true });
writeFileSync(path.join(ownMapsDir, "stage-bg.png"), PNG_1X1);

const accounts = createAccountStore(path.join(work, "accounts.json"));
const fakeWallpaperBytes = Buffer.alloc(1024, 0x42);
const wallpapers = {
  list: () => [{ id: "stage-loop.webm", name: "Stage Loop" }],
  file: (id) => (id === "stage-loop.webm" ? { bytes: fakeWallpaperBytes, mime: "video/webm" } : null),
};
const fakeDiceBytes = Buffer.from("dice-texture-bytes-1234567890");
const dicePacks = {
  list: () => [{ id: "test-pack", name: "Test Pack", problems: [] }],
  file: (id) => (id === "test-pack/tex.png" ? { bytes: fakeDiceBytes, mime: "image/png" } : null),
  refresh: () => {},
};
const ownMaps = { folder: () => ownMapsDir };

const prevHb = process.env.KRAKEN_HEARTBEAT_MS;
const prevGrace = process.env.KRAKEN_GRACE_MS;
process.env.KRAKEN_HEARTBEAT_MS = "250";
process.env.KRAKEN_GRACE_MS = "5000";

const server = createTableServer({ accounts, ownMaps, wallpapers, dicePacks });
const openSockets = [];

try {
  const info = await server.listen({ port: 0, password: "" });
  const dm = await connectSeat(info.port, { name: "DM", hostToken: info.hostToken });
  openSockets.push(dm.ws);
  assert.equal(dm.msg.type, "ok");
  assert.equal(dm.msg.you.role, "dm");

  // Publish a map with image + preload another image so HTTP & late-joiner tests have real data.
  server.setImage(PNG_1X1, "image/png");
  dm.ws.send(
    JSON.stringify({
      type: "scene",
      scene: {
        id: "hall-1",
        name: "Great Hall",
        width: 500,
        height: 500,
        padding: 0,
        backgroundColor: "#111111",
        grid: { size: 50, type: 1, color: "#000000", alpha: 0.2, distance: 5, units: "ft" },
        lights: [],
        tokens: [],
        walls: [{ id: "w1", x1: 10, y1: 10, x2: 10, y2: 490, category: "normal" }],
      },
    }),
  );
  await sleep(120);

  // 1. End-to-end hb / hb-ack + relayed zombie client reaping
  const relayed = await connectSeat(
    info.port,
    { name: "RelayedHero" },
    { "x-kraken-relay": "1", "x-kraken-relay-secret": info.relaySecret, "x-kraken-relay-ip": "203.0.113.42" },
  );
  openSockets.push(relayed.ws);
  assert.equal(relayed.msg.type, "ok", "relayed player should join cleanly");
  const ackPromise = waitForMsg(relayed.ws, (m) => m.type === "hb-ack");
  relayed.ws.send(JSON.stringify({ type: "hb", t: 987654 }));
  const ack = await ackPromise;
  assert.equal(ack.t, 987654, "host should echo hb-ack timestamp");
  // Now stay silent on relayed socket: host heartbeat (250ms * 3 = 750ms) MUST reap this zombie relayed socket.
  await waitForClose(relayed.ws, 2500);
  await sleep(50);
  const lingeringRelayed = server.snapshot().players.find((p) => p.name === "RelayedHero");
  assert.ok(lingeringRelayed?.lost, "reaped relayed zombie should enter lingering grace state");

  // 2. assetToken preserved across disconnect & reconnect + lingering HTTP authorization
  const alice1 = await connectSeat(info.port, { name: "Alice" });
  openSockets.push(alice1.ws);
  assert.equal(alice1.msg.type, "ok");
  const aliceToken = alice1.msg.you.assetToken;
  const imgUrl = `http://127.0.0.1:${info.port}/table/image?token=${aliceToken}`;
  assert.equal((await httpGet(imgUrl)).status, 200, "active seat fetches map image");

  // Drop Alice abruptly (no 4000) -> enters lingering
  alice1.ws.terminate();
  await waitForClose(alice1.ws);
  await sleep(60);
  assert.ok(server.snapshot().players.find((p) => p.name === "Alice" && p.lost), "dropped Alice should be lingering");
  assert.equal((await httpGet(imgUrl)).status, 200, "lingering seat assetToken must still authorize in-flight HTTP loads");

  const alice2 = await connectSeat(info.port, { name: "Alice", rejoin: true, reconnectToken: alice1.msg.you.reconnectToken });
  openSockets.push(alice2.ws);
  assert.equal(alice2.msg.type, "ok");
  assert.equal(alice2.msg.you.assetToken, aliceToken, "reconnecting within grace must preserve assetToken (no cache bust)");
  const aliceConnectLines = alice2.msg.chat.filter((l) => l.text === "Alice has connected.");
  assert.equal(aliceConnectLines.length, 1, "silent reconnect within grace must not emit duplicate connect chat");

  // Cleanly leave Alice so we have plenty of slots for the 12-player storm.
  alice2.ws.close(4000, "leave");
  await waitForClose(alice2.ws);
  await sleep(60);
  assert.ok(!server.snapshot().players.some((p) => p.name === "Alice"), "code 4000 intentional Leave must free seat immediately without lingering");
  assert.ok(dm.msgs.some((m) => m.type === "chat" && m.text === "Alice has disconnected."), "intentional Leave announces disconnect immediately");

  // Also clear RelayedHero before storm
  server.agent.kick("RelayedHero");

  // 3. 12-player simultaneous disconnect & reconnect storm (6 accounts + 6 guests)
  const stormNames = [];
  const stormAccounts = new Map();
  for (let i = 1; i <= 6; i++) {
    const name = `AcctPlayer${i}`;
    accounts.create(name, `secret-${i}`, { signIn: false });
    stormNames.push({ name, password: `secret-${i}`, isAcct: true });
  }
  for (let i = 1; i <= 6; i++) {
    stormNames.push({ name: `GuestPlayer${i}`, isAcct: false });
  }

  const wave1 = await Promise.all(
    stormNames.map((p) =>
      connectSeat(info.port, p.isAcct ? { name: p.name, account: { password: p.password } } : { name: p.name }),
    ),
  );
  for (const s of wave1) {
    assert.equal(s.msg.type, "ok", `wave1 join failed: ${JSON.stringify(s.msg)}`);
    openSockets.push(s.ws);
    stormAccounts.set(s.msg.you.name, { assetToken: s.msg.you.assetToken, accountToken: s.msg.you.accountToken || "", reconnectToken: s.msg.you.reconnectToken || "" });
  }

  // Drop all 12 simultaneously!
  await Promise.all(
    wave1.map((s) => {
      s.ws.terminate();
      return waitForClose(s.ws);
    }),
  );
  await sleep(80);
  const lostCount = server.snapshot().players.filter((p) => p.lost).length;
  assert.equal(lostCount, 12, `all 12 dropped players should be lingering (got ${lostCount})`);

  // Reconnect all 12 simultaneously (accounts via accountToken, guests via rejoin: true)!
  const wave2 = await Promise.all(
    stormNames.map((p) => {
      const saved = stormAccounts.get(p.name);
      return connectSeat(
        info.port,
        p.isAcct
          ? { name: p.name, rejoin: true, account: { token: saved.accountToken } }
          : { name: p.name, rejoin: true, reconnectToken: saved.reconnectToken },
      );
    }),
  );
  for (const s of wave2) {
    assert.equal(s.msg.type, "ok", `12-player storm reconnect failed: ${JSON.stringify(s.msg)}`);
    openSockets.push(s.ws);
    const prev = stormAccounts.get(s.msg.you.name);
    assert.equal(s.msg.you.assetToken, prev.assetToken, `${s.msg.you.name} should keep assetToken across storm reconnect`);
  }
  // Verify zero duplicate "has connected." spam for any storm player.
  const chatCheck = wave2[0].msg.chat;
  for (const p of stormNames) {
    const count = chatCheck.filter((l) => l.text === `${p.name} has connected.`).length;
    assert.equal(count, 1, `${p.name} should have exactly 1 connect message, got ${count}`);
  }

  // Leave 11 storm players cleanly so we keep 1 active guest ("GuestPlayer1") for step 4.
  await Promise.all(
    wave2.slice(0, 11).map((s) => {
      s.ws.close(4000, "leave");
      return waitForClose(s.ws);
    }),
  );
  const activeGuest = wave2[11]; // GuestPlayer6
  await sleep(60);

  // 4. Non-account rapid rejoin:true takeover requires valid reconnectToken (blocks seat hijack & account takeover)
  const dupRefused = await connectSeat(info.port, { name: "GuestPlayer6" });
  assert.equal(dupRefused.msg.type, "no", "duplicate guest without rejoin:true must be refused");
  assert.equal(dupRefused.msg.retry, true, "duplicate guest refusal keeps retry:true");

  const hijackNoToken = await connectSeat(info.port, { name: "GuestPlayer6", rejoin: true });
  assert.equal(hijackNoToken.msg.type, "no", "rejoin:true without reconnectToken must NOT hijack live guest seat");

  const hijackWrongToken = await connectSeat(info.port, { name: "GuestPlayer6", rejoin: true, reconnectToken: "forged-token", account: { password: "stolen-password" } });
  assert.equal(hijackWrongToken.msg.type, "no", "rejoin:true with wrong reconnectToken must NOT hijack or claim account");
  assert.ok(!accounts.has("GuestPlayer6"), "failed hijack must not create an account for GuestPlayer6");

  const takeover = await connectSeat(info.port, { name: "GuestPlayer6", rejoin: true, reconnectToken: activeGuest.msg.you.reconnectToken });
  openSockets.push(takeover.ws);
  assert.equal(takeover.msg.type, "ok", "guest with valid reconnectToken + rejoin:true must seamlessly take over stale socket");
  assert.equal(takeover.msg.you.assetToken, activeGuest.msg.you.assetToken, "guest takeover must preserve assetToken");
  await waitForClose(activeGuest.ws);

  // 5. Late-arriving player catch-up: Party Vision fog union, ok.preloaded, Theater Stage auth, Range 206, ETag 304, paused timer
  dm.ws.send(JSON.stringify({ type: "table-options", options: { partyVision: true, tokenFog: "pc", turnTimer: 30 } }));
  dm.ws.send(JSON.stringify({ type: "sight", on: true }));
  await sleep(80);
  // Place a token for GuestPlayer6 so Party Vision explores an area
  server.agent.map.place({ name: "Scout", owner: "GuestPlayer6", faction: "friend", x: 150, y: 150 }, { role: "dm", name: "GM" });
  // Preload a second image (distinct bytes so its hash differs from the active scene) for late joiners
  const preloadedBytes = Buffer.concat([PNG_1X1, Buffer.from("next-scene")]);
  server.preloadImage(preloadedBytes, "image/png");
  await sleep(150);

  // Create & launch a Theater Stage Act with @own|stage-bg.png
  const actRes = server.agent.theaterAction({ action: "create", act: { name: "Tavern Night", backdropKind: "picture", backdropId: "@own|stage-bg.png" } });
  const actId = actRes.acts?.[0]?.id;
  assert.ok(actId, "Theater act should be created");
  server.agent.theaterAction({ action: "live", id: actId });
  await sleep(80);

  // Late-arriving player joins mid-session!
  const late = await connectSeat(info.port, { name: "LateArrival" });
  openSockets.push(late.ws);
  assert.equal(late.msg.type, "ok");
  assert.ok(typeof late.msg.preloaded === "string" && late.msg.preloaded.includes("/table/image?token="), "late joiner ok must include preloaded image URL");
  assert.equal((await httpGet(`http://127.0.0.1:${info.port}${late.msg.preloaded}`)).status, 200, "late joiner can fetch preloaded scene");

  // Party Vision explored fog union arrives via explored message!
  const exploredMsg = late.msgs.find((m) => m.type === "explored") || (await waitForMsg(late.ws, (m) => m.type === "explored"));
  assert.ok(Array.isArray(exploredMsg.polygons) && exploredMsg.polygons.length > 0, "late joiner under Party Vision must receive explored party polygons");

  // Theater Stage @own backdrop authorized while Act is live, denied when Act stops
  const stagePicUrl = `http://127.0.0.1:${info.port}/table/own-picture?file=stage-bg.png&token=${late.msg.you.assetToken}`;
  assert.equal((await httpGet(stagePicUrl)).status, 200, "live Theater Stage @own backdrop must return 200 to players");
  server.agent.theaterAction({ action: "stop" });
  assert.equal((await httpGet(stagePicUrl)).status, 403, "stopped Theater Stage @own backdrop must return 403 to players");

  // HTTP Range/206 on /wallpaper/file for looping Stage videos (Chrome, Firefox, Safari)
  const wpRes = await httpGet(`http://127.0.0.1:${info.port}/wallpaper/file?id=stage-loop.webm&token=${late.msg.you.assetToken}`, { Range: "bytes=0-63" });
  assert.equal(wpRes.status, 206, "wallpaper video must support 206 Partial Content");
  assert.equal(wpRes.body.length, 64, "wallpaper Range response must be 64 bytes");
  assert.equal(wpRes.headers["content-range"], "bytes 0-63/1024");

  // ETag + private caching + 304 Not Modified on /dice/file
  const diceUrl = `http://127.0.0.1:${info.port}/dice/file?id=test-pack/tex.png&token=${late.msg.you.assetToken}`;
  const dice1 = await httpGet(diceUrl);
  assert.equal(dice1.status, 200);
  assert.ok(dice1.headers.etag, "dice file must include ETag");
  assert.ok(String(dice1.headers["cache-control"] || "").includes("max-age=3600"), "dice file must allow private caching");
  const dice2 = await httpGet(diceUrl, { "If-None-Match": dice1.headers.etag });
  assert.equal(dice2.status, 304, "dice file must return 304 Not Modified on matching ETag");

  // Paused turn timer freezes countdown for late/reconnecting players
  const gmSeat = { role: "dm", name: "GM" };
  server.agent.combat.add({ name: "Hero", initiative: 15, hp: 10, ac: 14 }, gmSeat);
  await server.agent.combat.next(gmSeat);
  dm.ws.send(JSON.stringify({ type: "table-options", options: { paused: true } }));
  await sleep(80);
  const pausedA = await connectSeat(info.port, { name: "PausedCheckA" });
  openSockets.push(pausedA.ws);
  const left1 = pausedA.msg.combat?.timer?.left;
  assert.equal(pausedA.msg.combat?.timer?.paused, true, "paused combat timer must flag paused:true");
  await sleep(320);
  const pausedB = await connectSeat(info.port, { name: "PausedCheckB" });
  openSockets.push(pausedB.ws);
  const left2 = pausedB.msg.combat?.timer?.left;
  assert.equal(left1, left2, `paused turn timer left should freeze (${left1} vs ${left2})`);

  // 6. relayClient.cjs live mock relay test (ws-close 4000 forwarding, HTTP streaming, zombie ping/pong reconnect)
  let relayConns = 0;
  let answerPong = true;
  let currentHostWs = null;
  const mockRelayHttp = http.createServer();
  const mockRelayWss = new WebSocketServer({ server: mockRelayHttp });
  const httpResponses = new Map();
  mockRelayWss.on("connection", (ws) => {
    relayConns += 1;
    currentHostWs = ws;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.t === "ping" && answerPong) {
        ws.send(JSON.stringify({ t: "pong" }));
      } else if (msg.t === "http-head") {
        const prev = httpResponses.get(msg.id) || { chunks: [] };
        prev.status = msg.status;
        httpResponses.set(msg.id, prev);
      } else if (msg.t === "http-chunk") {
        httpResponses.get(msg.id)?.chunks.push(Buffer.from(msg.b64, "base64"));
      } else if (msg.t === "http-end") {
        const entry = httpResponses.get(msg.id);
        if (entry) {
          entry.done = { status: entry.status, body: Buffer.concat(entry.chunks) };
          entry.resolve?.(entry.done);
        }
      }
    });
  });
  await new Promise((r) => mockRelayHttp.listen(0, "127.0.0.1", r));
  const relayPort = mockRelayHttp.address().port;
  const prevLobby = process.env.KRAKEN_LOBBY_URL;
  process.env.KRAKEN_LOBBY_URL = `http://127.0.0.1:${relayPort}`;

  const relay = startRelay({ id: "testtable", key: "testkey", port: info.port, relaySecret: info.relaySecret });
  try {
    const ready = await relay.ready;
    assert.equal(ready.ok, true, "relayClient should connect to local mock relay");
    assert.equal(relayConns, 1);

    // Test relayed ws-open -> join -> ws-close(4000) frees seat immediately (no lingering!)
    currentHostWs.send(JSON.stringify({ t: "ws-open", id: "c1", path: "/", ip: "198.51.100.9" }));
    await sleep(80);
    currentHostWs.send(JSON.stringify({ t: "ws-msg", id: "c1", data: JSON.stringify({ type: "join", name: "RelayLeaver" }) }));
    await sleep(120);
    assert.ok(server.snapshot().players.some((p) => p.name === "RelayLeaver" && !p.lost), "relayed player should be seated");
    currentHostWs.send(JSON.stringify({ t: "ws-close", id: "c1", code: 4000, reason: "leave" }));
    await sleep(120);
    assert.ok(!server.snapshot().players.some((p) => p.name === "RelayLeaver"), "relayed ws-close(4000) must forward code 4000 and skip lingering");

    // Test relayed HTTP streaming
    const httpDone = new Promise((resolve) => {
      httpResponses.set("h1", { status: 0, chunks: [], resolve });
    });
    currentHostWs.send(
      JSON.stringify({
        t: "http-req",
        id: "h1",
        method: "GET",
        path: `/table/image?token=${late.msg.you.assetToken}`,
        headers: {},
        ip: "198.51.100.9",
      }),
    );
    const relayedHttp = await httpDone;
    assert.equal(relayedHttp.status, 200);
    assert.ok(relayedHttp.body.equals(PNG_1X1), "relayed HTTP image bytes must match verbatim");

    // Test zombie relay tunnel detection: stop answering pong -> relayClient terminates & reconnects!
    answerPong = false;
    const deadline = Date.now() + 4500;
    while (relayConns < 2 && Date.now() < deadline) await sleep(50);
    assert.ok(relayConns >= 2, `relayClient must detect missing pong and reconnect automatically (conns=${relayConns})`);
  } finally {
    if (prevLobby === undefined) delete process.env.KRAKEN_LOBBY_URL;
    else process.env.KRAKEN_LOBBY_URL = prevLobby;
    await relay.stop();
    mockRelayWss.close();
    mockRelayHttp.close();
  }

  console.log("resilience: PASS (hb/reap, assetToken keep, 12-player storm, leave/rejoin, late-joiner sync, stage auth, Range 206, ETag 304, paused timer, relayClient)");
} finally {
  if (prevHb === undefined) delete process.env.KRAKEN_HEARTBEAT_MS;
  else process.env.KRAKEN_HEARTBEAT_MS = prevHb;
  if (prevGrace === undefined) delete process.env.KRAKEN_GRACE_MS;
  else process.env.KRAKEN_GRACE_MS = prevGrace;
  for (const ws of openSockets) {
    try { ws.terminate(); } catch { /* ignore */ }
  }
  await server.stop();
}
