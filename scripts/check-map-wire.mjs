// Real WebSocket clients. Measure the map messages alone, without compression.
import "./loopback.mjs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import { createTableServer } from "../electron/tableServer.cjs";
import { callTool } from "../electron/agent/tools.cjs";
import { createMapReader } from "../shared/map/stream.mjs";

const server = createTableServer({});
const sockets = [];
async function until(test, label) {
  for (let i = 0; i < 400; i++) {
    if (test()) return;
    await delay(10);
  }
  throw Error("Timed out waiting for " + label);
}

async function connect(port, name, hostToken, protocol = 1) {
  const ws = new WebSocket("ws://127.0.0.1:" + port);
  sockets.push(ws);
  const send = data => ws.send(JSON.stringify(data));
  const read = createMapReader(() => assert.fail("Unexpected sequence gap for " + name));
  const seat = { send, ws, maps: [], messages: [] };
  ws.on("message", bytes => {
    const message = JSON.parse(bytes);
    if (message.type === "map" || message.type === "map-change") {
      const view = read(message);
      seat.maps.push({ type: message.type, view, bytes: bytes.length });
      seat.view = view;
    } else seat.messages.push(message);
  });
  await once(ws, "open");
  send({ type: "join", name, password: "", hostToken, mapProtocol: protocol });
  await until(() => seat.messages.some(m => m.type === "ok"), "join " + name);
  return seat;
}

try {
  const { port, hostToken } = await server.listen({ port: 0, password: "" });
  const gm = await connect(port, "DM", hostToken);
  const players = await Promise.all(["Ann", "Bob", "Cam", "Don"].map(name => connect(port, name)));
  const legacy = await connect(port, "Eli", null, 0);
  const active = [gm, ...players];
  const all = [...active, legacy];
  const scene = {
    id: "hall", name: "Hall", width: 4096, height: 4096, padding: 0, backgroundColor: "#000",
    grid: { size: 50, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" },
    walls: [], lights: [],
    tokens: Array.from({ length: 100 }, (_, i) => ({
      id: "piece-" + i, name: i === 99 ? "Private figure" : "Piece " + i,
      x: (i % 20) * 50, y: 100 + Math.floor(i / 20) * 50,
      width: 50, height: 50, disposition: -1, hidden: i === 99,
    })),
  };
  gm.send({ type: "scene", scene });
  await until(() => all.every(s => s.view?.sceneId === "hall"), "scene");
  assert.equal(gm.view.tokens.length, 100);
  assert.equal(players[0].view.tokens.length, 0); // no vision source
  await callTool("kraken_line_of_sight", { on: false }, { table: () => server });
  await until(() => all.every(s => !s.view.sight), "reveal");
  for (const seat of [...players, legacy]) {
    assert.equal(seat.view.tokens.length, 99);
    assert(!JSON.stringify(seat.view).includes("Private figure"));
  }
  const id = gm.view.tokens[0].id;
  let full = 0, sent = 0;
  for (let i = 0; i < 20; i++) {
    const x = 425 + i * 50;
    gm.send({ type: "token-move", id, x, y: 425 });
    await until(() => all.every(s => s.view.tokens.find(t => t.id === id)?.x === x), "move " + i);
    for (const seat of active) {
      const packet = seat.maps.at(-1);
      assert.equal(packet.type, "map-change");
      full += Buffer.byteLength(JSON.stringify(packet.view));
      sent += packet.bytes;
    }
    assert.equal(legacy.maps.at(-1).type, "map");
    assert.deepEqual(players[0].view.tokens, legacy.view.tokens);
  }
  assert(sent < full * 0.1);
  console.log("100 updates across five seats:", sent, "bytes vs", full, "full map bytes");
  const counts = all.map(s => s.maps.length);
  players[0].send({ type: "map-resync" });
  await until(() => players[0].maps.length > counts[1], "new baseline");
  assert.equal(players[0].maps.at(-1).type, "map");
  assert.deepEqual(all.map(s => s.maps.length), counts.map((n, i) => n + Number(i === 1)));
  const newcomer = await connect(port, "Finn");
  await until(() => newcomer.view?.sceneId === "hall", "late join");
  assert.equal(newcomer.maps[0].type, "map");
  assert.deepEqual(newcomer.view.tokens, legacy.view.tokens);

  const make = { type: "op", op: "create", blank: true, input: {
    type: "character", name: "New character", visibility: "all", owner: "Bob", data: { forged: true },
  } };
  gm.send({ ...make, req: "gm" });
  await until(() => gm.messages.some(m => m.req === "gm"), "GM sheet");
  const secret = gm.messages.find(m => m.req === "gm").id;
  assert(secret);
  players[0].send({ ...make, req: "player" });
  await until(() => players[0].messages.some(m => m.req === "player"), "player sheet");
  const made = server.agent.records.get(players[0].messages.find(m => m.req === "player").id);
  assert.equal(made.name, "New character 2");
  assert.equal(made.owner, "Ann");
  assert.equal(made.visibility, "owner");
  assert(!made.data.forged);
  const roster = players[0].messages.filter(m => m.type === "roster").at(-1).roster;
  assert(roster.some(r => r.id === made.id));
  assert(!roster.some(r => r.id === secret));
  const guest = await connect(port, "Gale");
  const welcome = guest.messages.find(m => m.type === "ok");
  assert(!welcome.roster.some(r => r.id === secret));
  assert(!welcome.records.some(r => r.id === secret || r.id === made.id));
  console.log("MAP_WIRE_OK");
} finally {
  for (const ws of sockets) ws.close();
  await server.stop();
}
