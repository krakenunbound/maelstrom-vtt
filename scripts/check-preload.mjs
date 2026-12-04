// Preload for players (Foundry's Preload Scene): the GM's app sends the next map's picture ahead; every player is
// told its address, which is the very address the map gives once it is shown (so their browser has it cached).
// A player can fetch a preloaded picture, but never the table's own picture of a map not shared with them.
import "./loopback.mjs";
import { createRequire } from "node:module";
import { WebSocket } from "ws";

const require = createRequire(import.meta.url);
const { createTableServer } = require("../electron/tableServer.cjs");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function connect(port, join) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    ws.on("message", (data) => {
      const msg = JSON.parse(data.toString());
      inbox.push(msg);
      if (msg.type === "ok") resolve({ ws, inbox, send: (body) => ws.send(JSON.stringify(body)) });
    });
    ws.on("error", reject);
    ws.on("open", () => ws.send(JSON.stringify({ type: "join", ...join })));
  });
}
const settle = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms));
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const ownFolder = mkdtempSync(path.join(tmpdir(), "kraken-own-"));
writeFileSync(path.join(ownFolder, "Letter.png"), Buffer.from("a handout"));
const server = createTableServer({ ownMaps: { folder: () => ownFolder } });
const info = await server.listen({ port: 0, password: "" });
const dm = await connect(info.port, { name: "DM", hostToken: info.hostToken });
const ann = await connect(info.port, { name: "Ann" });
try {
  const base = `http://127.0.0.1:${info.port}`;
  const first = Buffer.from("first map picture");
  const next = Buffer.from("the next map's picture");
  server.setImage(first, "image/png");
  dm.send({ type: "scene", scene: { id: "a", name: "A", width: 100, height: 100, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1 }, walls: [], lights: [], tokens: [] } });
  await settle();
  const asked = server.preloadImage(next, "image/webp");
  assert(asked === 1, `one player asked: ${asked}`);
  await settle();
  const pre = [...ann.inbox].reverse().find((msg) => msg.type === "preload");
  assert(pre && /^\/table\/image\?token=.+&v=[0-9a-f]{16}$/.test(pre.url), `Ann is told where: ${JSON.stringify(pre)}`);
  const got = await fetch(`${base}${pre.url}`);
  assert(got.ok && Buffer.from(await got.arrayBuffer()).equals(next) && got.headers.get("content-type") === "image/webp", "she fetches the preloaded picture");
  // Shown later: the map's picture address is the one she fetched.
  server.setImage(next, "image/webp");
  dm.send({ type: "scene", scene: { id: "b", name: "B", width: 100, height: 100, padding: 0, backgroundColor: "#000", grid: { size: 50, type: 1 }, walls: [], lights: [], tokens: [] } });
  await settle();
  const shown = [...ann.inbox].reverse().find((msg) => msg.type === "scene" || (msg.type === "map" && msg.scene));
  const address = shown?.scene?.image ?? shown?.image;
  assert(address === pre.url, `the shown map's address is the preloaded one: ${address} vs ${pre.url}`);
  // A wrong hash is nothing.
  const wrong = await fetch(`${base}${pre.url.replace(/v=[0-9a-f]+/, "v=0000000000000000")}`);
  assert(wrong.status === 404 || Buffer.from(await wrong.arrayBuffer()).equals(next), "a made-up hash gets nothing else");
  console.log("ok preload: the next map's picture sent ahead, at the address it has once shown");
  // A handout of the GM's (Images > This campaign): a player gets it only once it is shared with them.
  const tokenOf = (seat) => new URL(`http://x${[...seat.inbox].reverse().find((msg) => msg.type === "preload")?.url ?? pre.url}`).searchParams.get("token");
  const own = `${base}/table/own-picture?token=${tokenOf(ann)}&file=Letter.png`;
  assert((await fetch(own)).status === 403, "not before it is shared");
  server.agent?.showImage ? server.agent.showImage("@own", "Letter.png", "Letter") : dm.send({ type: "image-share", book: "@own", file: "Letter.png", name: "Letter" });
  await settle();
  const handout = await fetch(own);
  assert(handout.ok && Buffer.from(await handout.arrayBuffer()).toString() === "a handout", `shared: she has it (${handout.status})`);
  console.log("ok a handout of the GM's reaches a player once it is shared");
} finally {
  dm.ws.close();
  ann.ws.close();
  await server.stop?.();
}
setTimeout(() => process.exit(0), 100);
