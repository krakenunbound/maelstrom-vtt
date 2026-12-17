// Priority 4 Host Scale & Bundle Budget Gate:
// 1. Verifies Vite bundle splitting (no duplicate three.webgpu chunk, slim index entry, vendor chunks).
// 2. Simulates 12 simultaneous players + GM (13 seats) on a Castles & Crusades dungeon map (80 walls,
//    12 doors, 8 lights, 40 tokens, 20 combat entries): verifies join isolation (no O(P^2) broadcast storm),
//    rapid 13-seat fan-out latency, and bounded memory across sustained ticks.
import "./loopback.mjs";
import assert from "node:assert/strict";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");
const { callTool } = require("../electron/agent/tools.cjs");

const root = fileURLToPath(new URL("../", import.meta.url));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- 1. Bundle Splitting & Size Budget Check --------------------------------
const assetsDir = join(root, "dist", "assets");
if (existsSync(assetsDir)) {
  const files = readdirSync(assetsDir).filter((f) => f.endsWith(".js"));
  const webgpuDup = files.find((f) => /^three\.webgpu-/i.test(f));
  assert.equal(webgpuDup, undefined, `Duplicate three.webgpu bundle must not be emitted: ${webgpuDup}`);
  for (const chunk of ["vendor-react-", "vendor-three-", "vendor-physics-", "vendor-zip-"]) {
    assert.ok(files.some((f) => f.startsWith(chunk)), `Expected manualChunk ${chunk}*.js in dist/assets`);
  }
  const indexJs = files.find((f) => /^index-.*\.js$/.test(f));
  assert.ok(indexJs, "Missing dist/assets/index-*.js");
  const indexBytes = statSync(join(assetsDir, indexJs)).size;
  assert.ok(indexBytes < 550 * 1024, `index bundle too large: ${(indexBytes / 1024).toFixed(1)} KiB (limit 550 KiB)`);
  console.log(`ok bundles: ${indexJs} = ${(indexBytes / 1024).toFixed(1)} KiB, zero three.webgpu duplicate, all 4 vendor chunks split`);
}

// --- 2. 12 Simultaneous Players + GM (13 Seats) Dungeon Stress Test ---------
function buildDungeonScene() {
  const walls = [];
  let id = 1;
  // 80 walls + 12 doors arranged in a realistic multi-room 4000x4000 dungeon grid
  for (let r = 1; r <= 4; r++) {
    for (let c = 0; c < 10; c++) {
      const isDoor = (r + c) % 3 === 0 && walls.filter((w) => w.door > 0).length < 12;
      walls.push({
        id: `w-h-${id++}`,
        x1: c * 400,
        y1: r * 750,
        x2: c * 400 + 360,
        y2: r * 750,
        sight: 20,
        move: 20,
        door: isDoor ? 1 : 0,
        ds: 0,
      });
    }
  }
  for (let c = 1; c <= 4; c++) {
    for (let r = 0; r < 10; r++) {
      walls.push({
        id: `w-v-${id++}`,
        x1: c * 750,
        y1: r * 400,
        x2: c * 750,
        y2: r * 400 + 340,
        sight: 20,
        move: 20,
        door: 0,
        ds: 0,
      });
    }
  }
  const lights = Array.from({ length: 8 }, (_, i) => ({
    id: `l-${i}`,
    x: 400 + (i % 4) * 900,
    y: 400 + Math.floor(i / 4) * 1600,
    bright: 30,
    dim: 60,
    color: "#ffbe6b",
  }));
  const tokens = Array.from({ length: 28 }, (_, i) => ({
    id: `npc-${i}`,
    name: `Goblin ${i + 1}`,
    x: 225 + (i % 7) * 500,
    y: 225 + Math.floor(i / 7) * 800,
    width: 50,
    height: 50,
    disposition: -1,
    hidden: false,
  }));
  return {
    id: "scale-dungeon",
    name: "Castle Zagyg — 12-Player Hall",
    width: 4000,
    height: 4000,
    padding: 0,
    backgroundColor: "#111",
    darkness: 0.65,
    grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" },
    lights,
    tokens,
    walls,
  };
}

function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    let mapMessages = 0;
    let deltaMessages = 0;
    let totalBytes = 0;
    let exploredBytes = 0;
    let lastMap = null;
    const tokenCoords = new Map();
    let resolved = false;
    ws.on("message", (raw) => {
      const text = raw.toString();
      const byteLen = Buffer.byteLength(text);
      const msg = JSON.parse(text);
      if (resolved) {
        totalBytes += byteLen;
        if (msg.type === "explored") exploredBytes += byteLen;
      }
      if (msg.type === "ok" && !resolved) {
        resolved = true;
        resolve({
          ws,
          ok: msg,
          send: (m) => ws.send(JSON.stringify(m)),
          counts: () => ({ map: mapMessages, delta: deltaMessages }),
          bytes: () => ({ total: totalBytes, explored: exploredBytes }),
          tokenPos: (id) => tokenCoords.get(id) ?? null,
          resetCounts: () => { mapMessages = 0; deltaMessages = 0; totalBytes = 0; exploredBytes = 0; },
          lastMap: () => lastMap,
        });
      } else if (msg.type === "map") {
        mapMessages += 1;
        lastMap = msg;
        if (Array.isArray(msg.tokens)) {
          tokenCoords.clear();
          for (const t of msg.tokens) tokenCoords.set(t.id, { x: t.x, y: t.y });
        }
      } else if (msg.type === "map-change") {
        deltaMessages += 1;
        lastMap = msg;
        if (Array.isArray(msg.replace)) {
          for (const [, t] of msg.replace) {
            if (t && t.id) tokenCoords.set(t.id, { x: t.x, y: t.y });
          }
        }
      }
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", mapProtocol: 1, ...join })));
    setTimeout(() => {
      if (!resolved) reject(new Error(`join timed out for ${join.name}`));
    }, 5000);
  });
}

const server = createTableServer({ ruleset: "Castles & Crusades" });
const sockets = [];
try {
  const info = await server.listen({ port: 0, password: "" });
  const ctx = { table: () => server };
  const tool = async (name, args) => JSON.parse((await callTool(name, args, ctx)).content[0].text);

  const dm = await connect(info.port, { name: "DM", password: "", hostToken: info.hostToken });
  sockets.push(dm.ws);
  dm.send({ type: "scene", scene: buildDungeonScene() });
  await wait(80);

  // Connect first 11 players and place each player's C&C character token + add to combat tracker.
  const players = [];
  const playerTokens = [];
  for (let i = 1; i <= 11; i++) {
    const p = await connect(info.port, { name: `Player${i}`, password: "" });
    sockets.push(p.ws);
    players.push(p);
    const rec = server.agent.records.create(
      { type: "character", name: `Hero ${i}`, owner: `Player${i}`, visibility: "all", data: { senses: i % 2 === 0 ? "Darkvision 60 ft." : "" } },
      server.agent.seat,
    );
    const col = 2 + (i % 6) * 4;
    const row = 2 + Math.floor(i / 6) * 4;
    const placed = await tool("kraken_token_place", { recordId: rec.id, col, row });
    const tokId = placed.id ?? placed.token?.id;
    const liveTok = server.agent.map.tokens().find((t) => t.id === tokId);
    playerTokens.push({ seat: p, id: tokId, x: liveTok?.x ?? col * 50 + 25, y: liveTok?.y ?? row * 50 + 25 });
    await tool("kraken_combat", { action: "add", recordId: rec.id, faction: "friend" });
  }
  for (let i = 0; i < 9; i++) {
    await tool("kraken_combat", { action: "add", entry: { name: `Goblin ${i + 1}`, faction: "foe", hp: 7, ac: 13 } });
  }
  await wait(120);

  // Join isolation test: reset counters for Players 1..11, then join Player 12.
  // With sessions.cjs sendMaps(ws), existing players must receive ZERO full map broadcasts from Player 12's join.
  for (const p of players) p.resetCounts();
  const p12 = await connect(info.port, { name: "Player12", password: "" });
  sockets.push(p12.ws);
  players.push(p12);
  await wait(120);
  const spuriousMapBroadcasts = players.slice(0, 11).reduce((sum, p) => sum + p.counts().map + p.counts().delta, 0);
  assert.equal(spuriousMapBroadcasts, 0, `Expected 0 spurious map broadcasts to existing 11 seats on Player12 join, got ${spuriousMapBroadcasts}`);
  const rec12 = server.agent.records.create({ type: "character", name: "Hero 12", owner: "Player12", visibility: "all", data: { senses: "Darkvision 60 ft." } }, server.agent.seat);
  const placed12 = await tool("kraken_token_place", { recordId: rec12.id, col: 10, row: 10 });
  const tok12 = placed12.id ?? placed12.token?.id;
  const live12 = server.agent.map.tokens().find((t) => t.id === tok12);
  playerTokens.push({ seat: p12, id: tok12, x: live12?.x ?? 525, y: live12?.y ?? 525 });
  await wait(100);

  // Measure 60 sequential token-move fan-outs across all 13 connected seats (GM + 12 players).
  const latencies = [];
  for (let step = 0; step < 60; step++) {
    const mover = playerTokens[step % playerTokens.length];
    mover.x += step % 2 === 0 ? 50 : -50;
    const beforeMover = mover.seat.counts().map + mover.seat.counts().delta;
    const beforeDm = dm.counts().map + dm.counts().delta;
    const t0 = performance.now();
    mover.seat.send({ type: "token-move", id: mover.id, x: mover.x, y: mover.y });
    const deadline = Date.now() + 2000;
    while (
      (mover.seat.counts().map + mover.seat.counts().delta === beforeMover ||
        dm.counts().map + dm.counts().delta === beforeDm) &&
      Date.now() < deadline
    ) {
      await wait(1);
    }
    assert.ok(Date.now() < deadline, `Step ${step} token-move timed out`);
    latencies.push(performance.now() - t0);
  }
  latencies.sort((a, b) => a - b);
  const median = latencies[Math.floor(latencies.length / 2)];
  const p95 = latencies[Math.floor(latencies.length * 0.95)];
  assert.ok(median < 35, `13-seat fan-out median ${median.toFixed(1)}ms exceeded 35ms budget`);
  assert.ok(p95 < 120, `13-seat fan-out p95 ${p95.toFixed(1)}ms exceeded 120ms budget`);

  // Audit Q05: Verify Party Vision + fog memory byte budgets, final token convergence across all seats, and mid-sync reconnect.
  dm.send({ type: "options", patch: { partyVision: true, tokenFog: true } });
  await wait(80);
  for (const p of players) p.resetCounts();
  dm.resetCounts();
  const pvSteps = 24;
  for (let step = 0; step < pvSteps; step++) {
    const mover = playerTokens[step % playerTokens.length];
    mover.x += step % 2 === 0 ? 50 : -50;
    mover.y += step % 4 < 2 ? 50 : -50;
    mover.seat.send({ type: "token-move", id: mover.id, x: mover.x, y: mover.y });
    await wait(8);
  }
  await wait(120);
  const pvTotalBytes = players.reduce((sum, p) => sum + p.bytes().total, 0);
  const pvExploredBytes = players.reduce((sum, p) => sum + p.bytes().explored, 0);
  const bytesPerMove = pvTotalBytes / pvSteps;
  const exploredPerMove = pvExploredBytes / pvSteps;
  // Guards N01 regression: before incremental explored deltas, Party Vision sent >7 MB/move across 12 players.
  assert.ok(exploredPerMove < 200 * 1024, `Party Vision explored bytes/move ${(exploredPerMove / 1024).toFixed(1)} KiB exceeded 200 KiB budget`);
  assert.ok(bytesPerMove < 900 * 1024, `Party Vision total bytes/move ${(bytesPerMove / 1024).toFixed(1)} KiB exceeded 900 KiB budget`);
  // Verify every connected seat and the GM converged on the server's authoritative final coordinates.
  const serverById = new Map(server.agent.map.tokens().map((t) => [t.id, { x: t.x, y: t.y }]));
  for (const pt of playerTokens) {
    const auth = serverById.get(pt.id);
    assert.ok(auth, `Missing authoritative server token for ${pt.id}`);
    const gmPos = dm.tokenPos(pt.id);
    const seatPos = pt.seat.tokenPos(pt.id);
    assert.deepEqual(gmPos, auth, `GM position mismatch for ${pt.id}`);
    assert.deepEqual(seatPos, auth, `Seat position mismatch for ${pt.id}`);
  }
  // Mid-sync reconnect: disconnect Player12 and rejoin; verify it immediately receives its exact final token position.
  p12.ws.close();
  await wait(40);
  const p12Re = await connect(info.port, { name: "Player12", password: "" });
  sockets.push(p12Re.ws);
  await wait(100);
  const pt12 = playerTokens[playerTokens.length - 1];
  assert.deepEqual(p12Re.tokenPos(pt12.id), serverById.get(pt12.id), "Reconnected seat must receive exact final token position");

  console.log(
    `ok 12+GM (13 seats, 80 walls, 12 doors, 40 tokens, 20 combat entries): join isolation 0 spurious broadcasts; 60 fan-out ticks median ${median.toFixed(1)}ms, p95 ${p95.toFixed(1)}ms; Party Vision ${(exploredPerMove / 1024).toFixed(1)} KiB explored/move, ${(bytesPerMove / 1024).toFixed(1)} KiB total/move, all seats converged + reconnect verified`,
  );
} finally {
  for (const ws of sockets) {
    try { ws.close(); } catch { /* ignore */ }
  }
  await server.stop();
}
