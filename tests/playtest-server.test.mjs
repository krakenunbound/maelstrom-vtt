import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (data) => inbox.push(JSON.parse(data.toString())));
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
    const start = Date.now();
    const poll = setInterval(() => {
      const ok = inbox.find((m) => m.type === "ok");
      if (ok || Date.now() - start > 4000) {
        clearInterval(poll);
        if (ok) resolve({ ws, inbox, ok, send: (msg) => ws.send(JSON.stringify(msg)) });
        else reject(new Error("join timed out"));
      }
    }, 10);
  });
}

async function waitFor(seat, pred, label) {
  const start = Date.now();
  while (Date.now() - start < 4000) {
    const found = [...seat.inbox].reverse().find(pred);
    if (found) return found;
    await wait(15);
  }
  throw new Error(`timed out waiting for ${label}; errors=${JSON.stringify(seat.inbox.filter((m) => m.type === "error"))}`);
}

test("Play test button starts isolated playtest without ReferenceError, handles moves/doors, and never mutates live scene", async () => {
  const changes = [];
  const server = createTableServer({
    ruleset: "PFRPG",
    onChange: (kind) => changes.push(kind),
  });
  const info = await server.listen({ port: 0, password: "" });
  const dm = await connect(info.port, { name: "DM", password: "", hostToken: info.hostToken });

  try {
    const scene = {
      id: "haunted-house-001",
      name: "haunted house 001",
      width: 600,
      height: 400,
      padding: 0,
      backgroundColor: "#000",
      grid: { size: 100, type: 1, color: "#000", alpha: 0.2, distance: 5, units: "ft" },
      lights: [],
      tokens: [],
      walls: [
        // Vertical wall at x=300 with a closed door spanning y=100..200
        { id: "w-top", x1: 300, y1: 0, x2: 300, y2: 100, sight: 20, move: 20, door: 0, ds: 0 },
        { id: "d-mid", x1: 300, y1: 100, x2: 300, y2: 200, sight: 20, move: 20, door: 1, ds: 0 },
        { id: "w-bot", x1: 300, y1: 200, x2: 300, y2: 400, sight: 20, move: 20, door: 0, ds: 0 },
      ],
    };

    dm.send({ type: "scene", scene });
    await waitFor(dm, (m) => m.type === "map" && m.sceneId === "haunted-house-001", "initial scene");

    const changesBeforePlaytest = changes.length;

    // 1. Click "Play test" (exact message sent by the UI button)
    dm.send({ type: "playtest", on: true });
    const ptMap = await waitFor(
      dm,
      (m) => m.type === "map" && m.testing === true && Boolean(m.test?.id),
      "playtest start"
    );
    assert.equal(dm.inbox.filter((m) => m.type === "error").length, 0, "Play test must not emit any error");
    const testId = ptMap.test.id;
    assert.ok(ptMap.tokens.some((t) => t.id === testId), "Test token should appear on playtest map");

    // 2. Place test token on left of closed door, configure vision/lamp/ambient
    dm.send({ type: "playtest", on: true, at: { x: 250, y: 150 }, vision: 60, lamp: "lantern", ambient: "night" });
    const placedMap = await waitFor(
      dm,
      (m) => m.type === "map" && m.testing === true && m.test?.vision === 60 && m.test?.lamp === "lantern" && m.test?.ambient === "night",
      "playtest configure"
    );
    const placedId = placedMap.test.id;

    // 3. Attempt to move test token across closed door -> blocked by wall
    const noticeCountBefore = dm.inbox.filter((m) => m.type === "notice").length;
    dm.send({ type: "token-move", id: placedId, x: 350, y: 150, snap: false });
    await waitFor(
      dm,
      (m) => m.type === "notice" && /wall is in the way/i.test(m.text),
      "closed door blocks test token"
    );
    assert.ok(dm.inbox.filter((m) => m.type === "notice").length > noticeCountBefore);

    // 4. Open door in playtest -> playtest map updates via onChange -> sendMaps()
    dm.send({ type: "door", id: "d-mid", state: 1 });
    await waitFor(
      dm,
      (m) => m.type === "map" && m.testing === true && m.doors?.some((d) => d.id === "d-mid" && d.state === 1),
      "playtest door open update"
    );

    // 5. Move test token through the now-open door -> succeeds and updates GM view
    dm.send({ type: "token-move", id: placedId, x: 350, y: 150, snap: false });
    await waitFor(
      dm,
      (m) => m.type === "map" && m.testing === true && m.tokens?.some((t) => t.id === placedId && t.x >= 320),
      "test token moved through open door"
    );

    // 6. Turn Play test off -> live map must be completely unmutated (door still closed, 0 tokens, no campaign save triggered)
    dm.send({ type: "playtest", on: false });
    const liveAgain = await waitFor(
      dm,
      (m) => m.type === "map" && m.testing === false && m.sceneId === "haunted-house-001",
      "playtest off"
    );
    assert.equal(liveAgain.tokens.length, 0, "Live scene must have no test tokens");
    assert.equal(liveAgain.doors.find((d) => d.id === "d-mid")?.state, 0, "Live door must remain closed");
    assert.equal(changes.length, changesBeforePlaytest, "Play test must never trigger live campaign save onChange");
  } finally {
    dm.ws.close();
    await server.stop();
  }
});
